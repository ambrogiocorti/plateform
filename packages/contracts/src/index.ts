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
  removed: z.array(z.string().min(1).max(60)).max(20).default([]),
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
    type: z.literal("counter.sale"),
    payload: z.object({
      billId: Id,
      lines: z.array(OrderLineInput).min(1).max(100),
      payments: z
        .array(z.object({ paymentId: Id, method: PaymentMethodSchema, amount: CentsSchema.positive(), tip: CentsSchema.nonnegative().default(0) }))
        .min(1)
        .max(5),
    }),
  }),
  CommandMeta.extend({
    type: z.literal("day.open"),
    payload: z.object({ dayId: Id, openingFloat: CentsSchema.nonnegative() }),
  }),
  CommandMeta.extend({
    type: z.literal("day.close"),
    payload: z.object({ dayId: Id, countedCash: CentsSchema.nonnegative(), reason: z.string().max(200).optional() }),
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

/* ------------------------------------------------------------------ */
/* Configuration snapshot published by the cloud to the hub (§3.2).   */
/* ------------------------------------------------------------------ */

const NameSchema = z.string().min(1).max(120);

export const VariantGroupSchema = z.object({
  id: Id,
  name: NameSchema,
  min: z.number().int().min(0),
  max: z.number().int().min(1),
  options: z.array(z.object({ id: Id, name: NameSchema, surcharge: CentsSchema.nonnegative() })).min(1),
});

export const ProductSchema = z.object({
  id: Id,
  name: NameSchema,
  categoryId: Id,
  price: CentsSchema.nonnegative(),
  allergens: z.array(z.string().max(40)).default([]),
  variantGroups: z.array(VariantGroupSchema).default([]),
  removable: z.array(z.string().max(60)).default([]),
  course: z.number().int().min(1).max(9).default(1),
  /** Counted portions available at the start of the shift; null = not counted. */
  portions: z.number().int().nonnegative().nullable().default(null),
});
export type ProductConfig = z.infer<typeof ProductSchema>;

export const TableSchema = z.object({
  id: Id,
  label: NameSchema,
  seats: z.number().int().min(1).max(500),
  assignedWaiterIds: z.array(Id).default([]),
});

export const UserSchema = z.object({
  id: Id,
  name: NameSchema,
  roles: z.array(RoleSchema).min(1),
});

export const ConfigSnapshot = z.object({
  version: z.number().int().positive(),
  venueName: NameSchema,
  licensedModules: z.array(ModuleKeySchema),
  enabledModules: z.array(ModuleKeySchema),
  courses: z.number().int().min(1).max(9).default(4),
  categories: z.array(z.object({ id: Id, name: NameSchema })),
  products: z.array(ProductSchema),
  tables: z.array(TableSchema),
  users: z.array(UserSchema),
});
export type ConfigSnapshot = z.infer<typeof ConfigSnapshot>;
