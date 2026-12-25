(globalThis as any).OfficeRuntime = {
  storage: { getItem: jest.fn().mockResolvedValue("test-api-key-123") },
};
(globalThis as any).fetch = jest.fn();
(globalThis as any).CustomFunctions = { associate: jest.fn() } as any;

import { oilpriceGet } from "../../src/functions/functions";

const respond = (body: unknown) =>
  ((globalThis as any).fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => body,
  });

describe("UK NBP gas and Irish power settlement curves", () => {
  beforeEach(() => {
    ((globalThis as any).fetch as jest.Mock).mockClear();
  });

  test("renders the curve with its trading date and unit", async () => {
    respond({
      currency: "GBp",
      unit: "pence per therm",
      trade_date: "2026-12-23",
      contracts: [
        { contract: "2027-Q1", period: "quarter", settlement: 161.73, derived: true },
      ],
    });

    await expect(oilpriceGet("/v1/futures/nbp-gas")).resolves.toEqual([
      ["trade_date", "contract", "period", "settlement", "derived", "unit"],
      ["2026-12-23", "2027-Q1", "quarter", 161.73, true, "pence per therm"],
    ]);
  });

  test("renders one contract's history, one row per trading date", async () => {
    respond({
      unit: "EUR per MWh",
      contract: "2027-Q1",
      settlements: [{ trade_date: "2026-12-23", settlement: 138.2 }],
    });

    await expect(
      oilpriceGet("/v1/futures/irish-power/historical", "contract=2027-Q1"),
    ).resolves.toEqual([
      ["contract", "trade_date", "settlement", "unit"],
      ["2027-Q1", "2026-12-23", 138.2, "EUR per MWh"],
    ]);
  });

  test.each(["/v1/futures/nbp-gas/curve", "/v1/futures/irish-power/ohlc"])(
    "rejects %s, a route the API does not have",
    async (path) => {
      await oilpriceGet(path);
      expect((globalThis as any).fetch).not.toHaveBeenCalled();
    },
  );
});
