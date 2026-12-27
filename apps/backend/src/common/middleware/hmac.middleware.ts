import {
  Injectable,
  Logger,
  NestMiddleware,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { Request, Response, NextFunction } from 'express';

import crypto from 'crypto-js';
import { safeCompare } from '../utils/crypto.utils';

/** What a gateway's X-HMAC-Auth carries, once read. */
interface HmacCredentials {
  username?: string;
  algorithm?: string;
  headers?: string;
  signature?: string;
}

const CREDENTIAL_FIELDS = [
  'username',
  'algorithm',
  'headers',
  'signature',
] as const;

/**
 * The credentials, or null unless they are a JSON object whose fields are
 * all strings: anything else is refused, not left to throw.
 */
function parseCredentials(raw: string): HmacCredentials | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object') return null;
  const fields = parsed as Record<string, unknown>;
  const allStrings = CREDENTIAL_FIELDS.every(
    (key) => typeof fields[key] === 'string',
  );
  return allStrings ? (fields as HmacCredentials) : null;
}

@Injectable()
export class HMACMiddleware implements NestMiddleware {
  private readonly apiKeys: Map<string, string>;
  private readonly logger = new Logger(HMACMiddleware.name, {
    timestamp: true,
  });

  constructor(private readonly configService: ConfigService) {
    this.apiKeys =
      this.configService.get<Map<string, string>>('apiKeys') ||
      new Map<string, string>();
    this.logger.log(
      `Loaded API keys for clients: ${Array.from(this.apiKeys.keys()).join(', ') || 'NONE'}`,
    );
  }

  private async validateRequest(
    req: Request,
    _res: Response,
    next: NextFunction,
  ) {
    // Use X-HMAC-Auth header (Proxy-Authorization is stripped by browsers)
    const headerValue = req.headers['x-hmac-auth'];
    const proxyAuth = Array.isArray(headerValue) ? headerValue[0] : headerValue;

    const hmac = proxyAuth?.split(' ');

    const credentials =
      hmac?.length === 2 && hmac[0].toLowerCase() === 'hmac'
        ? parseCredentials(hmac[1])
        : null;
    // Only a client we hold a key for can sign: an unknown one would
    // otherwise be checked against an empty key, which anyone can sign with.
    const apiKey = credentials?.username
      ? this.apiKeys.get(credentials.username)
      : undefined;

    if (credentials?.headers && apiKey) {
      const headers = credentials.headers.split(',');
      const signatureString = headers
        .map((key: string) => {
          if (key.toLowerCase() === '@request-target') {
            return `${req.method.toLocaleLowerCase()} ${req.path}`;
          } else {
            return `${key.toLowerCase()}: ${req.headers[key]}`;
          }
        })
        .join('\n');

      let signatureHash = '';

      // SHA-1 is no longer accepted; the gateway signs with SHA-256.
      switch (credentials.algorithm) {
        case 'hmac-sha256':
          signatureHash = crypto.enc.Base64.stringify(
            crypto.HmacSHA256(signatureString, apiKey),
          );
          break;
        case 'hmac-sha512':
          signatureHash = crypto.enc.Base64.stringify(
            crypto.HmacSHA512(signatureString, apiKey),
          );
          break;
      }

      // Use constant-time comparison to prevent timing attacks
      // @see https://github.com/OpusPopuli/opuspopuli/issues/195
      if (
        signatureHash &&
        typeof credentials.signature === 'string' &&
        safeCompare(signatureHash, credentials.signature)
      ) {
        return next();
      }
    }

    throw new UnauthorizedException('Invalid X-HMAC-Auth', {
      cause: new Error('HMAC validation failed'),
      description: 'HMAC authentication is invalid or missing.',
    });
  }

  use(req: Request, res: Response, next: NextFunction) {
    // Skip HMAC validation for OPTIONS preflight requests
    if (req.method === 'OPTIONS') {
      return next();
    }

    return this.validateRequest(req, res, next);
  }
}
