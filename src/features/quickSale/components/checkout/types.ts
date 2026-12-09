import type { useRedemptions } from "@/features/quickSale/hooks/useRedemptions";
import type { CartItem, QuickSaleClient } from "@/features/quickSale/types";
import type { BillTotals } from "@/features/quickSale/utils/calculations";
import type { ValidateCouponResult } from "@/types/coupon";
import type { CheckoutSaleSplitEntry, PosStaffMember, SalePaymentMethod } from "@/types/sales";

export type CheckoutStep = "review" | "payment";
export type DiscountApplyTarget = "service" | "product" | "package" | "membership" | "entireBill";
export type ExtraChargeKey = "convenienceFee" | "otherCharges" | "serviceCharge";

/** The client's package as an opt-in "Package" benefit (web parity). */
export type PackageBenefit = {
  checked: boolean;
  onToggle: (value: boolean) => void;
  packageName: string;
  remainingSessions: number;
  totalSessions: number;
};

export type CheckoutSheetProps = {
  appliedCoupon: ValidateCouponResult | null;
  consumableProductNames: Record<string, string>;
  couponCode: string;
  couponError: string | null;
  discountApplyTo: DiscountApplyTarget[];
  extraCharges: Record<ExtraChargeKey, string>;
  gstPreviewAmount: number;
  hasItems: boolean;
  includeGst: boolean;
  initialStep: CheckoutStep;
  initialStaffValidationAttempted?: boolean;
  /**
   * The bill's invoice number, shown beside the client on the payment step.
   * Absent on a brand-new sale: the server issues the number at checkout, so
   * there is nothing truthful to show until the bill exists.
   */
  invoiceNumber?: string | null;
  isApplyingCoupon: boolean;
  isCheckingOut: boolean;
  isPricingLoading: boolean;
  isPricingPending: boolean;
  isSaving: boolean;
  isSuccess: boolean;
  pricingError: string | null;
  items: CartItem[];
  /** Omit to hide "Add More" (payment-only checkout has no cart to go back to). */
  onAddMore?: () => void;
  onApplyCoupon: () => void;
  onAssignStaff: (lineId: string, staffId: string | null, staffName: string | null) => void;
  onChangeCouponCode: (value: string) => void;
  onChangeDiscountApplyTo: (targets: DiscountApplyTarget[]) => void;
  onChangeCustomer: () => void;
  onChangeExtraCharge: (key: ExtraChargeKey, value: string) => void;
  onChangeOverallDiscount: (value: string, type: "flat" | "percentage", percentage: number) => void;
  onChangeTip: (value: string) => void;
  onClose: () => void;
  onCompleteSale: (payment: {
    method: SalePaymentMethod;
    paidAmount: number;
    splitEntries?: CheckoutSaleSplitEntry[];
  }) => void;
  onRemoveCoupon: () => void;
  onRemoveItem: (lineId: string) => void;
  onRequireClientDetails?: () => void;
  /**
   * Omit to hide the save button entirely. A brand-new Quick Sale has no save
   * step at all (web parity: AppointmentModal hides its whole footer while
   * `quickSale && !showPaymentSection`) — only an existing draft or booking
   * can be saved, which is web's "Update Appointment".
   */
  onSavePending?: () => void;
  onSetConsumableActualQty: (lineId: string, productId: string, actualQty: number) => void;
  onSetQuantity: (lineId: string, quantity: number) => void;
  onToggleIncludeGst: () => void;
  overallDiscountInput: string;
  overallDiscountPercent: number;
  overallDiscountType: "flat" | "percentage";
  /** Shown only while a client package covers a service on the bill. */
  packageBenefit?: PackageBenefit | null;
  productStockErrors: Record<string, string>;
  redemptions: ReturnType<typeof useRedemptions>;
  renderInline?: boolean;
  selectedClient: QuickSaleClient;
  staffOptions: PosStaffMember[];
  submitError: string | null;
  tipInput: string;
  totals: BillTotals;
  visible: boolean;
};
