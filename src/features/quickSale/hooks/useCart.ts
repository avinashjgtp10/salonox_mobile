import { useCallback, useMemo, useReducer, useRef } from "react";

import type { CartItem, CartItemSource } from "@/features/quickSale/types";
import { localItemTime } from "@/features/quickSale/utils/itemTime";
import { parseDurationToMinutes, sequenceStartTimes } from "@/features/appointments/utils/serviceTimeSequencing";
import { buildInitialConsumables, scaleConsumables } from "@/features/quickSale/utils/consumables";
import { getPackageCoverageAllocations, reservePackageCoverage } from "@/features/quickSale/utils/packageCoverage";
import { clampCartItemQuantity, normalizeAvailableStock } from "@/features/quickSale/utils/stock";
import type { ConsumableRecipeItem } from "@/types/consumable";
import type { ClientPackage } from "@/types/package";
import type { SaleLineItemRequest } from "@/types/sales";

export type AddItemInput = {
  availableStock?: number;
  category?: string | null;
  categoryId?: string | null;
  consumables?: ConsumableRecipeItem[];
  defaultStaffId?: string | null;
  defaultStaffName?: string | null;
  duration?: string;
  startTime?: string;
  itemId: string;
  itemType: CartItemSource;
  name: string;
  packageCoverageClientPackageId?: string;
  packageCoverageRemaining?: number;
  packageCoverageServiceId?: string;
  taxAmount?: number;
  taxRate?: number;
  unitSize?: string;
  unitPrice: number;
};

type CartAction =
  | { type: "setTime"; lineId: string; startTime: string }
  | { input: AddItemInput; type: "add" }
  | { lineId: string; type: "remove" }
  | { index: number; item: CartItem; type: "restore" }
  | { lineId: string; quantity: number; type: "setQuantity" }
  | { lineId: string; staffId: string | null; staffName: string | null; type: "setStaff" }
  | { lineId: string; note: string; type: "setNote" }
  | { discountAmount: number; lineId: string; type: "setDiscount" }
  | { discountPercent: number; lineId: string; type: "setDiscountPercent" }
  | { lineId: string; type: "duplicate" }
  | { unitPrice: number; lineId: string; type: "setPrice" }
  | { input: AddItemInput; lineId: string; type: "replace" }
  | { actualQty: number; lineId: string; productId: string; type: "setConsumableActualQty" }
  | { stockByProductId: Record<string, number>; type: "setProductStock" }
  | { packages: ClientPackage[]; type: "recalculatePackageCoverage" }
  | { items: CartItem[]; type: "hydrate" }
  | { type: "clear" };

let lineIdCounter = 0;
const nextLineId = () => {
  lineIdCounter += 1;
  return `cart-line-${lineIdCounter}`;
};

// A percentage discount is a share of the line, so it has to be re-taken
// whenever the line's money changes. A flat amount is left exactly as typed,
// only re-capped, so nothing silently grows when the quantity goes up.
const withDiscount = (item: CartItem): CartItem => {
  const gross = item.unitPrice * item.quantity;
  const discountAmount = item.discountPercent === undefined
    ? Math.min(item.discountAmount, gross)
    : gross * (Math.min(100, Math.max(0, item.discountPercent)) / 100);
  return { ...item, discountAmount: Math.max(0, discountAmount) };
};

const withQuantity = (item: CartItem, quantity: number): CartItem => withDiscount({
  ...item,
  consumables: scaleConsumables(item.consumables, quantity),
  quantity,
});

const cartReducer = (state: CartItem[], action: CartAction): CartItem[] => {
  switch (action.type) {
    case "add": {
      const existing = state.find(
        (item) => item.itemType === action.input.itemType && item.itemId === action.input.itemId,
      );

      if (existing) {
        return state.map((item) => {
          if (item.lineId !== existing.lineId) {
            return item;
          }

          const itemWithLatestStock =
            item.itemType === "product"
              ? {
                  ...item,
                  availableStock: normalizeAvailableStock(
                    action.input.availableStock ?? item.availableStock ?? 0,
                  ),
                }
              : item;

          return withQuantity(
            itemWithLatestStock,
            clampCartItemQuantity(itemWithLatestStock, item.quantity + 1),
          );
        });
      }

      if (
        action.input.itemType === "product" &&
        normalizeAvailableStock(action.input.availableStock ?? 0) === 0
      ) {
        return state;
      }

      const newItem: CartItem = {
        availableStock:
          action.input.itemType === "product"
            ? normalizeAvailableStock(action.input.availableStock ?? 0)
            : undefined,
        category: action.input.category ?? null,
        categoryId: action.input.categoryId,
        consumables: buildInitialConsumables(action.input.consumables, 1),
        discountAmount: 0,
        duration: action.input.duration,
        startTime: action.input.startTime,
        itemId: action.input.itemId,
        itemType: action.input.itemType,
        lineId: nextLineId(),
        name: action.input.name,
        note: "",
        unitSize: action.input.unitSize,
        originalUnitPrice: action.input.unitPrice,
        packageCoverageClientPackageId: action.input.packageCoverageClientPackageId,
        packageCoverageRemaining: action.input.packageCoverageRemaining,
        packageCoverageServiceId: action.input.packageCoverageServiceId,
        quantity: 1,
        staffId: action.input.defaultStaffId ?? null,
        staffName: action.input.defaultStaffName ?? null,
        taxAmount: action.input.taxAmount,
        taxRate: action.input.taxRate,
        unitPrice: action.input.unitPrice,
      };

      return [...state, newItem];
    }

    case "remove":
      return state.filter((item) => item.lineId !== action.lineId);

    case "restore": {
      const existing = state.find(
        (item) => item.itemType === action.item.itemType && item.itemId === action.item.itemId,
      );

      if (existing) {
        return state.map((item) =>
          item.lineId === existing.lineId
            ? withQuantity(item, clampCartItemQuantity(item, item.quantity + action.item.quantity))
            : item,
        );
      }

      const restoredQuantity = clampCartItemQuantity(action.item, action.item.quantity);

      if (restoredQuantity === 0) {
        return state;
      }

      const next = [...state];
      next.splice(Math.min(action.index, next.length), 0, {
        ...action.item,
        quantity: restoredQuantity,
      });
      return next;
    }

    case "setQuantity": {
      const target = state.find((item) => item.lineId === action.lineId);

      if (!target) {
        return state;
      }

      const quantity = clampCartItemQuantity(target, action.quantity);

      return quantity === 0
        ? state.filter((item) => item.lineId !== action.lineId)
        : state.map((item) => (item.lineId === action.lineId ? withQuantity(item, quantity) : item));
    }

    case "setTime":
      return state.map(item => item.lineId === action.lineId ? { ...item, startTime: action.startTime, isManualTime: true } : item);
    case "setStaff":
      return state.map((item) =>
        item.lineId === action.lineId
          ? { ...item, staffId: action.staffId, staffName: action.staffName }
          : item,
      );

    case "setNote":
      return state.map((item) => (item.lineId === action.lineId ? { ...item, note: action.note } : item));

    case "setDiscount":
      return state.map((item) =>
        item.lineId === action.lineId
          ? {
              ...item,
              // Typing a cash amount drops any percentage this line carried:
              // the two are alternative ways of saying the same thing, and
              // keeping both would let the next quantity change overwrite the
              // amount just typed.
              discountPercent: undefined,
              discountAmount: Math.max(0, Math.min(action.discountAmount, item.unitPrice * item.quantity)),
            }
          : item,
      );

    case "setDiscountPercent":
      return state.map((item) =>
        item.lineId === action.lineId
          ? withDiscount({ ...item, discountPercent: Math.min(100, Math.max(0, action.discountPercent)) })
          : item,
      );

    case "setPrice":
      return state.map((item) =>
        item.lineId === action.lineId
          ? withDiscount({ ...item, unitPrice: Math.max(0, action.unitPrice) })
          : item,
      );

    case "duplicate": {
      const source = state.find((item) => item.lineId === action.lineId);

      if (!source) {
        return state;
      }

      return state.map((item) =>
        item.lineId === source.lineId
          ? withQuantity(item, clampCartItemQuantity(item, item.quantity + 1))
          : item,
      );
    }

    case "replace": {
      const target = state.find((item) => item.lineId === action.lineId);

      if (!target) {
        return state;
      }

      const existing = state.find(
        (item) =>
          item.lineId !== action.lineId &&
          item.itemType === action.input.itemType &&
          item.itemId === action.input.itemId,
      );

      if (existing) {
        return state
          .filter((item) => item.lineId !== action.lineId)
          .map((item) =>
            item.lineId === existing.lineId
              ? withQuantity(item, clampCartItemQuantity(item, item.quantity + target.quantity))
              : item,
          );
      }

      return state.map((item) =>
        item.lineId === action.lineId
          ? {
              ...item,
              category: action.input.category ?? null,
              categoryId: action.input.categoryId,
              consumables: buildInitialConsumables(action.input.consumables, item.quantity),
              duration: action.input.duration,
              itemId: action.input.itemId,
              name: action.input.name,
              originalUnitPrice: action.input.unitPrice,
              packageCoverageClientPackageId: action.input.packageCoverageClientPackageId,
              packageCoverageRemaining: action.input.packageCoverageRemaining,
              packageCoverageServiceId: action.input.packageCoverageServiceId,
              taxAmount: action.input.taxAmount,
              taxRate: action.input.taxRate,
              unitPrice: action.input.unitPrice,
            }
          : item,
      );
    }

    case "setConsumableActualQty":
      return state.map((item) =>
        item.lineId === action.lineId
          ? {
              ...item,
              consumables: item.consumables?.map((consumable) =>
                consumable.productId === action.productId
                  ? { ...consumable, actualQty: Math.max(0, action.actualQty), isActualQtyManual: true }
                  : consumable,
              ),
            }
          : item,
      );

    case "setProductStock":
      return state.map((item) =>
        item.itemType === "product" && item.itemId in action.stockByProductId
          ? {
              ...item,
              availableStock: normalizeAvailableStock(action.stockByProductId[item.itemId]),
            }
          : item,
      );

    case "recalculatePackageCoverage":
      return state.map((item) => {
        if (item.itemType !== "service") {
          return item;
        }

        const allocations = getPackageCoverageAllocations(item, action.packages);
        const primaryAllocation = allocations[0];

        return {
          ...item,
          packageCoverageAllocations: allocations.length > 0 ? allocations : undefined,
          packageCoverageClientPackageId: primaryAllocation?.clientPackageId,
          packageCoverageRemaining: allocations.reduce(
            (total, allocation) => total + allocation.remainingSessions,
            0,
          ) || undefined,
          packageCoverageServiceId: primaryAllocation?.serviceId,
        };
      });

    case "hydrate":
      return action.items.map((item) => ({
        ...item,
        lineId: item.lineId || nextLineId(),
      }));

    case "clear":
      return [];

    default:
      return state;
  }
};

export const useCart = (defaultTime?: string) => {
  const [rawItems, dispatch] = useReducer(cartReducer, []);
  // Stable fallback for carts opened without a slot time (e.g. dashboard Quick Sale).
  const fallbackTime = useRef(localItemTime(new Date().toISOString()) ?? "09:00").current;
  const baseTime = defaultTime ?? fallbackTime;
  // Services sharing a staff member are timed back-to-back from the sale start;
  // a row the user timed by hand keeps its time and anchors the rows after it.
  const items = useMemo(() => {
    const withCoverage = reservePackageCoverage(rawItems);
    const times = sequenceStartTimes(
      withCoverage.map((item) => ({
        durationMinutes: parseDurationToMinutes(item.duration),
        id: item.lineId,
        manualStartTime: item.isManualTime ? item.startTime : undefined,
        occupiesTime: item.itemType === "service",
        staffId: item.staffId,
      })),
      baseTime,
    );

    return withCoverage.map((item) => ({ ...item, startTime: times[item.lineId] ?? item.startTime }));
  }, [baseTime, rawItems]);

  const addItem = useCallback((input: AddItemInput) => {
    dispatch({ input: { ...input, startTime: input.startTime ?? baseTime }, type: "add" });
  }, [baseTime]);

  const removeItem = useCallback(
    (lineId: string) => {
      const index = items.findIndex((item) => item.lineId === lineId);
      const removed = items[index];

      dispatch({ lineId, type: "remove" });

      return removed && index >= 0 ? { index, item: removed } : null;
    },
    [items],
  );

  const restoreItem = useCallback(
    (item: CartItem, index: number) => dispatch({ index, item, type: "restore" }),
    [],
  );

  const setQuantity = useCallback(
    (lineId: string, quantity: number) => dispatch({ lineId, quantity, type: "setQuantity" }),
    [],
  );

  const setStaff = useCallback(
    (lineId: string, staffId: string | null, staffName: string | null) =>
      dispatch({ lineId, staffId, staffName, type: "setStaff" }),
    [],
  );

  const setNote = useCallback(
    (lineId: string, note: string) => dispatch({ lineId, note, type: "setNote" }),
    [],
  );

  const setDiscountPercent = useCallback(
    (lineId: string, discountPercent: number) => dispatch({ discountPercent, lineId, type: "setDiscountPercent" }),
    [],
  );

  const setDiscount = useCallback(
    (lineId: string, discountAmount: number) => dispatch({ discountAmount, lineId, type: "setDiscount" }),
    [],
  );

  const setPrice = useCallback(
    (lineId: string, unitPrice: number) => dispatch({ lineId, type: "setPrice", unitPrice }),
    [],
  );

  const setConsumableActualQty = useCallback(
    (lineId: string, productId: string, actualQty: number) =>
      dispatch({ actualQty, lineId, productId, type: "setConsumableActualQty" }),
    [],
  );

  const setProductStock = useCallback(
    (stockByProductId: Record<string, number>) =>
      dispatch({ stockByProductId, type: "setProductStock" }),
    [],
  );

  const duplicateItem = useCallback((lineId: string) => dispatch({ lineId, type: "duplicate" }), []);

  const replaceItem = useCallback(
    (lineId: string, input: AddItemInput) => dispatch({ input, lineId, type: "replace" }),
    [],
  );

  const recalculatePackageCoverage = useCallback(
    (packages: ClientPackage[]) => dispatch({ packages, type: "recalculatePackageCoverage" }),
    [],
  );

  const clearCart = useCallback(() => dispatch({ type: "clear" }), []);
  const setTime = useCallback((lineId: string, startTime: string) => dispatch({ type: "setTime", lineId, startTime }), []);
  const hydrateCart = useCallback((draftItems: CartItem[]) => {
    dispatch({ items: draftItems, type: "hydrate" });
  }, []);

  const toSaleLineItemRequests = useCallback((): SaleLineItemRequest[] => {
    return items.map((item) => ({
      discountAmount: item.discountAmount || undefined,
      itemId: item.itemId || undefined,
      itemType: item.itemType,
      name: item.name,
      quantity: item.quantity,
      staffId: item.staffId ?? undefined,
      unitPrice: item.unitPrice,
    }));
  }, [items]);

  const itemCount = useMemo(() => items.reduce((total, item) => total + item.quantity, 0), [items]);

  return {
    setTime,
    addItem,
    clearCart,
    duplicateItem,
    hydrateCart,
    itemCount,
    items,
    recalculatePackageCoverage,
    removeItem,
    replaceItem,
    restoreItem,
    setConsumableActualQty,
    setDiscount,
    setDiscountPercent,
    setNote,
    setPrice,
    setProductStock,
    setQuantity,
    setStaff,
    toSaleLineItemRequests,
  };
};
