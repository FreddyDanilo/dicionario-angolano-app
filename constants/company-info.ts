/**
 * Legal operator identification injected at build/deploy time via public
 * environment variables so no private fiscal or address details are committed
 * to the open-source repository.
 */
export interface OperatorLegalInfo {
  /** Registered legal name of the operator, when injected at build time. */
  legalName: string;
  /** Tax identification number (CUI), when injected at build time. */
  cui: string;
  /** Trade register number (Reg. Com.), when injected at build time. */
  regCom: string;
  /** Registered business address, when injected at build time. */
  address: string;
  /** Public support and privacy contact email. */
  supportEmail: string;
  /** EU/Romania ANPC Alternative Dispute Resolution (SAL) URL. */
  anpcSalUrl: string;
}

const env = process.env;

/**
 * Operator metadata resolved from `EXPO_PUBLIC_*` build variables.
 *
 * In public/local clones without `.env.local`, private fiscal/address fields
 * remain empty and are omitted from the rendered operator card.
 */
export const OPERATOR_INFO: OperatorLegalInfo = {
  legalName: env.EXPO_PUBLIC_OPERATOR_LEGAL_NAME?.trim() ?? "",
  cui: env.EXPO_PUBLIC_OPERATOR_CUI?.trim() ?? "",
  regCom: env.EXPO_PUBLIC_OPERATOR_REG_COM?.trim() ?? "",
  address: env.EXPO_PUBLIC_OPERATOR_ADDRESS?.trim() ?? "",
  supportEmail:
    env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || "support@dicionarioangolano.com",
  anpcSalUrl:
    env.EXPO_PUBLIC_ANPC_SAL_URL?.trim() || "https://anpc.ro/ce-este-sal/",
};
