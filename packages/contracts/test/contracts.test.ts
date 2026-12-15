import { describe, expect, it } from "vitest";
import { parseCommand } from "../src/index.js";

const meta = {
  commandId: "6f1c2b4e-8f1a-4c3b-9a55-1d2e3f4a5b6c",
  idempotencyKey: "device-1:42",
  deviceId: "0b7e7c0a-4a8f-4b0e-8f5a-2c1d3e4f5a6b",
  issuedAt: "2027-01-30T19:30:00+01:00",
};

describe("command contracts", () => {
  it("accepts a valid order.send and fills defaults", () => {
    const parsed = parseCommand({
      ...meta,
      type: "order.send",
      payload: {
        billId: "a3bb189e-8bf9-4888-9912-ace4e6543002",
        lines: [
          {
            itemId: "c56a4180-65aa-42ec-a945-5fd21dec0538",
            productId: "9b2f6a1e-3c4d-4e5f-8a9b-0c1d2e3f4a5b",
            quantity: 2,
            course: 1,
          },
        ],
      },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.data.type === "order.send") {
      expect(parsed.data.payload.lines[0]?.variantIds).toEqual([]);
    }
  });

  it("rejects float amounts and unknown command types", () => {
    expect(
      parseCommand({
        ...meta,
        type: "payment.register",
        payload: {
          billId: "a3bb189e-8bf9-4888-9912-ace4e6543002",
          paymentId: "c56a4180-65aa-42ec-a945-5fd21dec0538",
          method: "CASH",
          amount: 12.5,
        },
      }).success,
    ).toBe(false);
    expect(parseCommand({ ...meta, type: "table.explode", payload: {} }).success).toBe(false);
  });

  it("rejects commands without idempotency key", () => {
    const { idempotencyKey: _omit, ...rest } = meta;
    expect(parseCommand({ ...rest, type: "bill.close", payload: { billId: meta.commandId } }).success).toBe(false);
  });
});
