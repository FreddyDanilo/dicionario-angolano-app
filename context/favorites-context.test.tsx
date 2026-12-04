jest.mock("@/services/storage-kv", () => ({ KVStore: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(), getItemSync: jest.fn() }, storage: { getString: jest.fn(), set: jest.fn(), getBoolean: jest.fn(), getNumber: jest.fn(), remove: jest.fn() } }));
import { useEffect } from "react";
import { render, waitFor } from "@testing-library/react-native";
import { FavoritesProvider, useFavorites } from "./favorites-context";
import { Text } from "react-native";
import { KVStore } from "@/services/storage-kv";
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
const DummyComponent = () => {
  const { favorites, isLoading, addToFavorites } = useFavorites();
  useEffect(() => {
    if (!isLoading) {
      void addToFavorites("madié");
    }
  }, [isLoading, addToFavorites]);
  return (
    <Text>
      Loading: {isLoading.toString()} | Total: {favorites.length}
    </Text>
  );
};
describe("Context/FavoritesContext", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  it("should load favorites from KVStore on mount and allow adding", async () => {
    (KVStore.getItem as jest.Mock).mockResolvedValueOnce(
      JSON.stringify(["camba"])
    );
    (KVStore.setItem as jest.Mock).mockResolvedValue(true);
    const { getByText } = await render(
      <FavoritesProvider>
        <DummyComponent />
      </FavoritesProvider>
    );
    await waitFor(() => {
      expect(getByText("Loading: false | Total: 2")).toBeTruthy();
    });
    expect(KVStore.getItem).toHaveBeenCalledWith("words");
    expect(KVStore.setItem).toHaveBeenCalledWith(
      "words",
      JSON.stringify(["camba", "madié"])
    );
  });
});
