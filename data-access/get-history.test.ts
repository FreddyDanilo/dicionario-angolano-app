jest.mock("@/services/storage-kv", () => ({ KVStore: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(), getItemSync: jest.fn() }, storage: { getString: jest.fn(), set: jest.fn(), getBoolean: jest.fn(), getNumber: jest.fn(), remove: jest.fn() } }));
import { getHistory } from "./get-history";
import { KVStore } from "@/services/storage-kv";
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
}));
describe("DataAccess/getHistory", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  it("should return parsed history when data exists in KVStore", async () => {
    const mockHistory = [{ word: "camba" }, { word: "madié" }];
    (KVStore.getItem as jest.Mock).mockResolvedValueOnce(
      JSON.stringify(mockHistory)
    );
    const history = await getHistory();
    expect(KVStore.getItem).toHaveBeenCalledWith("@dictionary_history");
    expect(history).toEqual(mockHistory);
  });
  it("should return an empty array when KVStore is empty", async () => {
    (KVStore.getItem as jest.Mock).mockResolvedValueOnce(null);
    const history = await getHistory();
    expect(history).toEqual([]);
  });
  it("should catch errors and return an empty array if JSON parse fails", async () => {
    (KVStore.getItem as jest.Mock).mockResolvedValueOnce(
      "invalid-json-string"
    );
    const history = await getHistory();
    expect(history).toEqual([]);
  });
  it("should catch errors and return an empty array if getItem throws", async () => {
    (KVStore.getItem as jest.Mock).mockRejectedValueOnce(
      new Error("Storage Error")
    );
    const history = await getHistory();
    expect(history).toEqual([]);
  });
});
