import { clearAppCache } from "./cache-cleanup";

const mockDelete = jest.fn();
const mockList = jest.fn();

jest.mock("expo-file-system", () => ({
  Paths: {
    cache: {
      exists: true,
      list: () => mockList(),
    },
  },
}));

jest.mock("expo-image", () => ({
  Image: {
    clearDiskCache: jest.fn(),
    clearMemoryCache: jest.fn(),
  },
}));

describe("cache-cleanup", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockList.mockReturnValue([{ delete: mockDelete }, { delete: mockDelete }]);
  });

  it("deletes every entry in the cache directory", () => {
    const removed = clearAppCache();

    expect(mockDelete).toHaveBeenCalledTimes(2);
    expect(removed).toBe(2);
  });

  it("keeps going when a single entry cannot be deleted", () => {
    mockDelete.mockImplementationOnce(() => {
      throw new Error("Permission denied");
    });

    expect(() => clearAppCache()).not.toThrow();
    expect(mockDelete).toHaveBeenCalledTimes(2);
  });

  it("does nothing when the cache directory is missing", () => {
    const fileSystem = jest.requireMock<{
      Paths: { cache: { exists: boolean } };
    }>("expo-file-system");
    fileSystem.Paths.cache.exists = false;

    expect(clearAppCache()).toBe(0);
    expect(mockList).not.toHaveBeenCalled();

    fileSystem.Paths.cache.exists = true;
  });
});
