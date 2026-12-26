import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import type { TenantContext } from "../../tenancy/index.js";
import { PacksService } from "../application/packs.service.js";

/**
 * Passe AVANT toute lecture du corps de la requête : un compte qui n'est pas un compte de test reçoit 404 quoi qu'il
 * envoie (jamais un 400 qui dirait « cette route existe, ton corps est faux »). À placer après `TenantGuard`.
 */
@Injectable()
export class PacksOuvertsGuard implements CanActivate {
  constructor(@Inject(PacksService) private readonly packs: PacksService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{ tenant?: TenantContext }>();
    if (!req.tenant) return false;
    await this.packs.exiger(req.tenant);
    return true;
  }
}
