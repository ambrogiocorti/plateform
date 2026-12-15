import { ITEM_STATUSES, MODULES, PAYMENT_METHODS, ROLES } from "@plateform/domain";
import { z } from "zod";

/**
 * Wire contracts between clients, hub and cloud. Every command carries a
 * client-generated id and an idempotency key: repeating it never has a double
 * effect (prompt v2 §3.3).
 */
export const Id = z.uuid();
export const CentsSchema = z.number().int().safe();
export const RoleSchema = z.enum(ROLES);
export const ModuleKeySchema = z.enum(MODULES);
export const PaymentMethodSchema = z.enum(PAYMENT_METHODS);
export const ItemStatusSchema = z.enum(ITEM_STATUSES);

export const CommandMeta = z.object({
  commandId: Id,
  idempotencyKey: z.string().min(8).max(128),
  deviceId: Id,
  issuedAt: z.iso.datetime({ offset: true }),
  /** Version of the target entity the client based the command on. */
  expectedVersion: z.number().int().positive().optional(),
});

const OrderLineInput = z.object({
  itemId: Id,
  productId: Id,
  quantity: z.number().int().min(1).max(99),
  course: z.number().int().min(1).max(9),
  variantIds: z.array(Id).max(20).default([]),
  removedIngredientIds: z.array(Id).max(20).default([]),
  note: z.string().max(200).optional(),
});

export const Commands = z.discriminatedUnion("type", [
  CommandMeta.extend({
    type: z.literal("order.send"),
    payload: z.object({ billId: Id, lines: z.array(OrderLineInput).min(1).max(100) }),
  }),
  CommandMeta.extend({
    type: z.literal("course.fire"),
    payload: z.object({ billId: Id, course: z.number().int().min(1).max(9) }),
  }),
  CommandMeta.extend({
    type: z.literal("item.transition"),
    payload: z.object({
      itemId: Id,
      action: z.enum(["start", "ready", "serve", "cancel", "return"]),
      reason: z.string().max(200).optional(),
    }),
  }),
  CommandMeta.extend({
    type: z.literal("bill.open"),
    payload: z.object({
      billId: Id,
      tableId: Id.nullable(),
      name: z.string().min(1).max(40),
      covers: z.number().int().min(0).max(500),
    }),
  }),
  CommandMeta.extend({
    type: z.literal("bill.request"),
    payload: z.object({ billId: Id }),
  }),
  CommandMeta.extend({
    type: z.literal("payment.register"),
    payload: z.object({
      billId: Id,
      paymentId: Id,
      method: PaymentMethodSchema,
      amount: CentsSchema.positive(),
      tip: CentsSchema.nonnegative().default(0),
      allocations: z
        .array(z.object({ lineId: Id, quantity: z.number().int().min(1) }))
        .max(200)
        .default([]),
    }),
  }),
  CommandMeta.extend({
    type: z.literal("payment.void"),
    payload: z.object({ billId: Id, paymentId: Id }),
  }),
  CommandMeta.extend({
    type: z.literal("bill.close"),
    payload: z.object({ billId: Id }),
  }),
  CommandMeta.extend({
    type: z.literal("product.setSoldOut"),
    payload: z.object({ productId: Id, soldOut: z.boolean() }),
  }),
  CommandMeta.extend({
    type: z.literal("module.setEnabled"),
    payload: z.object({ module: ModuleKeySchema, enabled: z.boolean() }),
  }),
]);

export type Command = z.infer<typeof Commands>;
export type CommandType = Command["type"];

/** Hub reply to a command. `duplicate` = idempotency key already processed. */
export const CommandResult = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), commandId: Id, duplicate: z.boolean(), events: z.array(z.unknown()) }),
  z.object({
    ok: z.literal(false),
    commandId: Id,
    error: z.object({ code: z.string(), message: z.string(), details: z.record(z.string(), z.unknown()).optional() }),
  }),
]);
export type CommandResult = z.infer<typeof CommandResult>;

export function parseCommand(input: unknown) {
  return Commands.safeParse(input);
}
