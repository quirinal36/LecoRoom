import { z } from 'zod'
import { periods, rooms, proofs } from '../src/lib/booking'
import { courseById } from '../src/lib/courses'

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u)
export const slot = z.object({ room: z.enum(rooms), period: z.enum(periods), day: z.iso.date() }).strict()
export const picked = slot.extend({
  courseId: z
    .string()
    .refine((id) => !!courseById(id))
    .optional(),
})
export const items = z
  // Older pages still send a headcount. It is accepted and dropped.
  .array(picked.extend({ people: z.number().optional() }).transform(({ people: _, ...item }) => item))
  .min(1)
  .max(366)
export const company = z
  .object({
    company: text(60),
    businessNo: text(12)
      .regex(/^\d{3}-?\d{2}-?\d{5}$/)
      .transform((s) => s.replaceAll('-', '')),
    contact: text(30),
    phone: text(20)
      .regex(/^[0-9 -]+$/)
      .transform((s) => s.replace(/[ -]/g, ''))
      .pipe(z.string().regex(/^\d{8,11}$/)),
    email: z.email().max(120),
  })
  .strict()
export const quotation = z.object({ company, items }).strict()
export const checkout = z
  .object({
    contact: text(30),
    mobile: text(15)
      .transform((s) => s.replace(/[ -]/g, ''))
      .pipe(z.string().regex(/^01[016789]\d{7,8}$/)),
    amount: z.number().int().positive(),
    items,
    quoteId: text(50).optional(),
    agreed: z.literal(true),
    proof: z.enum(Object.keys(proofs) as (keyof typeof proofs)[]),
    invoice: company.extend({ ceo: text(30), address: text(130) }).optional(),
  })
  .strict()
  .refine((data) => (data.proof === 'invoice') === !!data.invoice)
export const confirmation = z
  .object({
    orderId: text(64),
    paymentKey: text(200),
    amount: z.number().int().positive(),
  })
  .strict()
