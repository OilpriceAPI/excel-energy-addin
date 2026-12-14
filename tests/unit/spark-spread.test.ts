/**
 * Unit tests for =OILPRICE.SPARK_SPREAD(...) and /v1/spreads/* allowlisting.
 */

import * as fs from "fs";
import * as path from "path";

const mockStorage = {
  getItem: jest.fn().mockResolvedValue("test-api-key-123"),
  setItem: jest.fn().mockResolvedValue(undefined),
};

(globalThis as any).OfficeRuntime = { storage: mockStorage };
(globalThis as any).fetch = jest.fn();
(globalThis as any).CustomFunctions = { associate: jest.fn() } as any;

import {
  oilpriceGet,
  oilpriceSparkSpread,
  registerOilpriceFunctions,
} from "../../src/functions/functions";

function mockFetchOnce(body: unknown, status = 200): void {
  ((globalThis as any).fetch as jest.Mock).mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "x-request-id": "spark-test" }),
    json: async () => body,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStorage.getItem.mockResolvedValue("test-api-key-123");
});

describe("OILPRICE.SPARK_SPREAD", () => {
  it("registers SPARK_SPREAD in CustomFunctions and functions.json", () => {
    registerOilpriceFunctions();
    expect((globalThis as any).CustomFunctions.associate).toHaveBeenCalledWith(
      "SPARK_SPREAD",
      oilpriceSparkSpread,
    );

    const metadata = JSON.parse(
      fs.readFileSync(
        path.join(__dirname, "..", "..", "src", "functions", "functions.json"),
        "utf8",
      ),
    );
    const fn = metadata.functions.find((f: any) => f.id === "SPARK_SPREAD");
    expect(fn).toBeDefined();
    expect(fn.name).toBe("SPARK_SPREAD");
    expect(fn.result).toEqual({ type: "number", dimensionality: "scalar" });
  });

  it("fetches derived-only clean spark spread for a zone with custom heatRate", async () => {
    mockFetchOnce({
      status: "success",
      data: {
        zone: "houston",
        spark_spread: 18.4,
        clean_spark_spread: 18.4,
        derived_metric: true,
        components_included: false,
      },
    });

    const val = await oilpriceSparkSpread("Houston", 7.2);
    expect(val).toBe(18.4);
    expect((globalThis as any).fetch).toHaveBeenCalledWith(
      "https://api.oilpriceapi.com/v1/spreads/spark?zone=houston&include_components=false&heat_rate=7.2",
      expect.any(Object),
    );
  });

  it("returns chp_effective_spread when chpThermalPct is provided", async () => {
    mockFetchOnce({
      status: "success",
      data: {
        zone: "de_lu",
        spark_spread: 24.15,
        clean_spark_spread: -2.42,
        chp_effective_spread: 12.16,
      },
    });

    const val = await oilpriceSparkSpread("de_lu", null, 52, 35);
    expect(val).toBe(12.16);
    expect((globalThis as any).fetch).toHaveBeenCalledWith(
      "https://api.oilpriceapi.com/v1/spreads/spark?zone=de_lu&include_components=false&efficiency=52&chp_thermal_efficiency=35",
      expect.any(Object),
    );
  });

  it("validates blank zone, conflicting heatRate+efficiency, and out-of-range params locally", async () => {
    expect(await oilpriceSparkSpread("")).toContain("#INVALID_ZONE");
    expect(await oilpriceSparkSpread("de_lu", 7.0, 52)).toContain("#INVALID_PARAM");
    expect(await oilpriceSparkSpread("de_lu", 2.0)).toContain("#INVALID_PARAM");
    expect(await oilpriceSparkSpread("de_lu", null, 95)).toContain("#INVALID_PARAM");
    expect(await oilpriceSparkSpread("de_lu", null, 52, 75)).toContain("#INVALID_PARAM");
    expect((globalThis as any).fetch).not.toHaveBeenCalled();
  });

  it("allows /v1/spreads/spark/all through OILPRICE.GET", async () => {
    mockFetchOnce({
      status: "success",
      data: {
        market: "eu",
        derived_metric: true,
        components_included: false,
        zones_requested: 11,
        zones_available: 1,
        spreads: [
          {
            zone: "de_lu",
            name: "Germany / Luxembourg",
            currency: "EUR",
            spark_spread: 24.15,
            clean_spark_spread: -2.42,
            dispatch_signal: "out_of_the_money",
          },
        ],
      },
    });

    const table = await oilpriceGet("/v1/spreads/spark/all", "market=eu");
    expect(table[0][0]).not.toContain("#");
    expect(table.length).toBeGreaterThan(1);
    expect((globalThis as any).fetch).toHaveBeenCalledWith(
      "https://api.oilpriceapi.com/v1/spreads/spark/all?market=eu",
      expect.any(Object),
    );
  });
});
