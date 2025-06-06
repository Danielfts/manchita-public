import { SetMetadata } from '@nestjs/common';

export const SKIP_JWT_KEY = 'isPublic';
export const SkipJwt = () => SetMetadata(SKIP_JWT_KEY, true);
