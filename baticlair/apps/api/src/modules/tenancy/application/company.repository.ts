import type { MembershipRole } from "../domain/tenant-context.js";

export interface CompanyMembershipView {
  companyId: string;
  companyName: string;
  role: MembershipRole;
  trades: string[];
  /** Le prénom de l'artisan quand on le connaît (donné au premier envoi), pour « Bonjour Greg » (audit du 18/12). */
  prenom?: string | null;
}

/** Coordonnées de l'entreprise (§45.3 en-tête du PDF, §45.2 signature du mail). */
export interface CompanyProfile {
  name: string;
  address: string | null;
  siret: string | null;
  phone: string | null;
  email: string | null;
  hasLogo: boolean;
  /** Le logo envoyé est celui de Mobiiz : il n'est jamais affiché (Greg, 6 décembre 2026). */
  logoMobiiz?: boolean;
}

/** Port de persistance des entreprises et de leurs membres. */
export interface CompanyRepository {
  profile(companyId: string): Promise<CompanyProfile | null>;
  setProfile(companyId: string, profile: Omit<CompanyProfile, "hasLogo" | "logoMobiiz">): Promise<void>;
  logo(companyId: string): Promise<{ bytes: Uint8Array; type: string } | null>;
  setLogo(companyId: string, logo: { bytes: Uint8Array; type: string } | null): Promise<void>;
  createWithOwner(name: string, ownerUserId: string, trades: string[], departement?: string | null, extra?: { phone: string | null; parcoursInscription: string | null }): Promise<CompanyMembershipView>;
  setDepartement(companyId: string, departement: string): Promise<void>;
  setTrades(companyId: string, trades: string[]): Promise<void>;
  listMembershipsOfUser(userId: string): Promise<CompanyMembershipView[]>;
  findMembership(userId: string, companyId: string): Promise<CompanyMembershipView | null>;
}

export const COMPANY_REPOSITORY = Symbol("COMPANY_REPOSITORY");
