import { z } from 'zod';

export const networkEnum = z.enum(['MTN', 'AIRTEL', 'GLO', '9MOBILE']);

export const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'Please enter your full name').max(80),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  phone: z.string().trim().min(10, 'Enter a valid Nigerian phone number').max(16),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  referral_code: z.string().trim().max(24).optional().or(z.literal(''))
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password')
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address')
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(20, 'Invalid reset token'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100)
});

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(10).max(16)
});

export const changePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8, 'New password must be at least 8 characters').max(100)
});

export const buyDataSchema = z.object({
  network: networkEnum,
  phone: z.string().trim().min(10).max(16),
  plan_id: z.string().trim().min(1, 'Select a data plan')
});

export const buyAirtimeSchema = z.object({
  network: networkEnum,
  phone: z.string().trim().min(10).max(16),
  amount: z.coerce.number().finite().positive().min(50, 'Minimum airtime is ₦50').max(50000, 'Maximum airtime is ₦50,000')
});

export const initPaystackSchema = z.object({
  amount: z.coerce.number().finite().min(100, 'Minimum funding amount is ₦100').max(1000000, 'Maximum single funding is ₦1,000,000')
});

export const bankTransferSchema = z.object({
  amount: z.coerce.number().finite().min(100, 'Minimum transfer amount is ₦100').max(5000000, 'Maximum single transfer is ₦5,000,000'),
  sender_name: z.string().trim().min(2, 'Enter the account/sender name').max(120),
  sender_bank: z.string().trim().min(2, 'Enter the bank you transferred from').max(80),
  reference: z.string().trim().min(4, 'Enter transfer reference or session ID').max(80).optional().or(z.literal('')),
  proof_note: z.string().trim().max(300).optional().or(z.literal(''))
});

export const adminWalletAdjustSchema = z.object({
  direction: z.enum(['credit', 'debit']),
  amount: z.coerce.number().finite().positive().max(10000000),
  reason: z.string().trim().min(3, 'Provide a clear audit reason').max(200)
});

export const adminDataPlanSchema = z.object({
  network: networkEnum,
  plan_type: z.enum(['SME', 'GIFTING', 'CORPORATE', 'AWOOF']),
  name: z.string().trim().min(2).max(100),
  size_label: z.string().trim().min(1).max(30),
  validity: z.string().trim().min(1).max(40),
  cost_price: z.coerce.number().finite().min(0),
  selling_price: z.coerce.number().finite().positive(),
  provider_code: z.string().trim().min(1).max(80),
  is_popular: z.boolean().optional().default(false),
  is_active: z.boolean().optional().default(true),
  sort_order: z.coerce.number().int().min(0).max(9999).optional().default(0)
});

export const adminAirtimeRateSchema = z.object({
  discount_percent: z.coerce.number().finite().min(0).max(30),
  provider_cost_percent: z.coerce.number().finite().min(50).max(100),
  min_amount: z.coerce.number().finite().min(50).max(10000),
  max_amount: z.coerce.number().finite().min(100).max(500000),
  is_active: z.boolean()
});

export const adminOfferSchema = z.object({
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().min(4).max(260),
  badge: z.string().trim().min(1).max(24).default('HOT DEAL'),
  cta_label: z.string().trim().min(1).max(28).default('Buy Now'),
  cta_route: z.string().trim().min(1).max(60).default('/data'),
  is_active: z.boolean().default(true),
  sort_order: z.coerce.number().int().min(0).max(999).default(0)
});

export function parseOrThrow(schema, payload) {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const first = result.error.issues[0];
    const err = new Error(first?.message || 'Invalid input');
    err.statusCode = 400;
    err.issues = result.error.issues;
    throw err;
  }
  return result.data;
}
