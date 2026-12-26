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
    mockList.mockReturnValue([
      { name: "tmp-1.cache", delete: mockDelete },
      { name: "tmp-2.cache", delete: mockDelete },
    ]);
  });

  it("deletes disposable entries in the cache directory", () => {
    const removed = clearAppCache();

    expect(mockDelete).toHaveBeenCalledTimes(2);
    expect(removed).toBe(2);
  });

  it("preserves Expo assets and registered font files", () => {
    const keepDelete = jest.fn();
    mockList.mockReturnValue([
      { name: "ExponentAsset-abc123.ttf", delete: keepDelete },
      { name: "SpaceGrotesk_400Regular.ttf", delete: keepDelete },
      { name: "custom.otf", delete: keepDelete },
      { name: "ExponentExperienceData", delete: keepDelete },
      { name: "com.apple.nsurlsessiond", delete: keepDelete },
      { name: "disposable.tmp", delete: mockDelete },
    ]);

    const removed = clearAppCache();

    expect(keepDelete).not.toHaveBeenCalled();
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(removed).toBe(1);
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
