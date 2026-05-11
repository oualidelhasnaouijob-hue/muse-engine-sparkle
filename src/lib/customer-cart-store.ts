import { create } from "zustand";
import { persist } from "zustand/middleware";

export type CustomerCartItem = {
  id: string;
  cartLineId: string;
  productId?: string;
  vendorId: string;
  name: string;
  price: number;
  measurementUnit: "Kg" | "Liter" | "Piece" | "Pack" | "Gram" | "Bunch" | "Tray" | "Box";
  image: string;
  alt: string;
  quantity: number;
};

type AddCartInput = Omit<CustomerCartItem, "quantity" | "cartLineId">;

type CustomerCartState = {
  items: CustomerCartItem[];
  isCartOpen: boolean;
  addItem: (item: AddCartInput) => void;
  increaseItem: (cartLineId: string) => void;
  decreaseItem: (cartLineId: string) => void;
  removeItem: (cartLineId: string) => void;
  clearCart: () => void;
  openCart: () => void;
  closeCart: () => void;
};

export const useCustomerCartStore = create<CustomerCartState>()(
  persist(
    (set) => ({
      items: [],
      isCartOpen: false,
      addItem: (item) =>
        set((state) => {
          const cartLineId = `${item.id}:${item.vendorId}`;
          const existingItem = state.items.find((cartItem) => cartItem.cartLineId === cartLineId);

          if (existingItem) {
            return {
              items: state.items.map((cartItem) =>
                cartItem.cartLineId === cartLineId
                  ? {
                      ...cartItem,
                      quantity: cartItem.quantity + 1,
                    }
                  : cartItem,
              ),
            };
          }

          return {
            items: [...state.items, { ...item, cartLineId, quantity: 1 }],
          };
        }),
      increaseItem: (cartLineId) =>
        set((state) => ({
          items: state.items.map((item) =>
            item.cartLineId === cartLineId ? { ...item, quantity: item.quantity + 1 } : item,
          ),
        })),
      decreaseItem: (cartLineId) =>
        set((state) => ({
          items: state.items
            .map((item) =>
              item.cartLineId === cartLineId ? { ...item, quantity: item.quantity - 1 } : item,
            )
            .filter((item) => item.quantity > 0),
        })),
      removeItem: (cartLineId) =>
        set((state) => ({
          items: state.items.filter((item) => item.cartLineId !== cartLineId),
        })),
      clearCart: () => set({ items: [] }),
      openCart: () => set({ isCartOpen: true }),
      closeCart: () => set({ isCartOpen: false }),
    }),
    {
      name: "bzaf-customer-cart",
      partialize: (state) => ({ items: state.items }),
    },
  ),
);
