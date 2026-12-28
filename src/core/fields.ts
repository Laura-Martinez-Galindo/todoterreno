import { z } from 'zod';

export const text = (max: number) => z.string().min(3).max(max);
export const file = z.string().min(1).max(200);
export const screenshots = z.array(z.string().max(200)).max(6);
