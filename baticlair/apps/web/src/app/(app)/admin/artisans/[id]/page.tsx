"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { BarreEnregistrer } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { formule, Info, jour, jourEtHeure, metier } from "@/components/admin-vue";
import { BackButton, Button, Card, ErrorNotice, INPUT, PageTitle, SectionTitle, Spinner } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

type Etat = "nouveau" | "en_cours" | "regle" | "prevenu";
interface Remontee {
  id: string;
  type: "signalement" | "erreur";
  sorte?: "ecran" | "serveur" | "envoi";
  le: string;
  premiereLe?: string;
  page: string;
  texte: string;
  nombre: number;
  etat: Etat;
  prevenuLe: string | null;
}
interface Fiche {
  infos: { entreprise: string; metiers: string[]; departement: string | null; adresse: string | null; siret: string | null; verifie: boolean; telephone: string | null; email: string | null; prenom: string | null; inscritLe: string; comptes: { nom: string; email: string; role: string }[] };
  compte: { email: string | null; emailConfirme: boolean; motDePasseChoisi: boolean; suspenduLe: string | null; derniereConnexion: string | null };
  abonnement: { formule: string; periodicite: string | null; statut: string; depuis: string | null; periodeFin: string | null; paiementRefuseLe: string | null; resiliationDemandeeLe: string | null; codePromo: string | null; factures: { numero: string; emiseLe: string; ht: number; formule: string }[] };
  site: { adresse: string; enLigne: boolean; publieUneFois: boolean; publieLe: string | null; masque: boolean } | null;
  activite: { listes: number; demandes: number; demandesEnvoyees: number; besoinsGroupes: number; negoces: number };
  quantitatifs: { id: string; titre: string; le: string; archive: boolean }[];
  demandesNegoces: { id: string; titre: string; le: string; negoces: number; reponses: number }[];
  groupe: { id: string; article: string; quantite: number; statut: string; le: string; session: string | null }[];
  remontees: Remontee[];
  note: { texte: string; modifieLe: string; modifiePar: string } | null;
  messages: { canal: "email" | "cloche"; objet: string; le: string }[];
  gestes: { action: string; par: string; le: string }[];
}

const ETATS: Record<Etat, { texte: string; classe: string }> = {
  nouveau: { texte: "Nouveau", classe: "border-danger text-danger" },
  en_cours: { texte: "En cours", classe: "border-line text-ink" },
  regle: { texte: "Réglé", classe: "border-ok text-ok" },
  prevenu: { texte: "Artisan prévenu", classe: "border-ok bg-ok/10 text-ok" },
};
const SORTES: Record<string, string> = { ecran: "Plantage d'un écran", serveur: "Erreur serveur", envoi: "Échec d'un envoi" };
const STATUTS_ABO: Record<string, string> = { aucun: "Jamais abonné", actif: "Actif", essai: "Actif", echec: "Paiement refusé", resilie: "Résilié", termine: "Terminé", annule: "Terminé" };
const GESTES: Record<string, string> = {
  note: "Note interne modifiée",
  lien_mot_de_passe: "Lien « Choisis ton mot de passe » renvoyé",
  email_confirmation: "E-mail de confirmation renvoyé",
  depublier_site: "Site dépublié",
  republier_site: "Site republié",
  suspendre: "Compte suspendu",
  reactiver: "Compte réactivé",
};

type Action = "lien_mot_de_passe" | "email_confirmation" | "depublier_site" | "republier_site" | "suspendre" | "reactiver";
const CONFIRMATIONS: Record<Action, string> = {
  lien_mot_de_passe: "Renvoyer le lien « Choisis ton mot de passe » à son adresse e-mail ?",
  email_confirmation: "Renvoyer l'e-mail de confirmation de son adresse ?",
  depublier_site: "Dépublier son site ? Il ne sera plus en ligne. Rien n'est effacé.",
  republier_site: "Remettre son site en ligne, tel qu'il était publié ?",
  suspendre: "Suspendre ce compte ? Il ne pourra plus se connecter et ses connexions en cours sont fermées. Rien n'est effacé.",
  reactiver: "Réactiver ce compte ? Il pourra de nouveau se connecter.",
};

/**
 * LA FICHE D'UN ARTISAN, POUR L'AIDER AU TÉLÉPHONE (Greg, 9 décembre 2026) : tout en un écran. Jamais ses messages avec les
 * négoces ni ses clients, jamais de connexion à sa place. Chaque geste de support se confirme et va au journal de l'admin.
 */
export default function AdminFicheArtisanPage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin/artisans" />
      <PorteAdmin>
        <FicheArtisan />
      </PorteAdmin>
    </div>
  );
}

function FicheArtisan() {
  const { id } = useParams<{ id: string }>();
  const charger = useCallback((signal: AbortSignal) => api<Fiche>(`/v1/admin/vue/artisans/${encodeURIComponent(id)}`, { signal }), [id]);
  const { data, error, reload } = useResource(charger);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const { infos, compte, abonnement: abo, site, activite } = data;
  return (
    <>
      <div className="flex flex-col gap-1">
        <PageTitle>{infos.entreprise || "Entreprise sans nom"}</PageTitle>
        <p className="text-[16px] text-muted">
          {[infos.metiers.map(metier).join(", ") || null, infos.departement ? `Département ${infos.departement}` : null, `Dernière connexion : ${jourEtHeure(compte.derniereConnexion)}`].filter(Boolean).join(" · ")}
        </p>
        {compte.suspenduLe ? (
          <p role="status" className="self-start rounded-full border border-danger px-3 py-1 text-[14px] font-bold text-danger">
            Compte suspendu depuis le {jour(compte.suspenduLe)}
          </p>
        ) : null}
      </div>
      <p className="text-[14px] text-muted">Ses messages avec les négoces et ses clients ne s&apos;affichent jamais ici, et personne ne peut se connecter à sa place.</p>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle>Entreprise</SectionTitle>
          <dl>
            <Info titre="Adresse">{infos.adresse ?? "Non dite"}</Info>
            <Info titre="SIRET">{infos.siret ? `${infos.siret}${infos.verifie ? " · vérifié" : " · non vérifié"}` : "Non dit"}</Info>
            <Info titre="Contact">{[infos.prenom, infos.telephone].filter(Boolean).join(" · ") || "Non dit"}</Info>
            <Info titre="E-mail">
              <span className="break-all">{infos.email ?? "Non dit"}</span>
            </Info>
            <Info titre="Inscrit le">{jour(infos.inscritLe)}</Info>
            <Info titre="Comptes">{infos.comptes.map((c) => c.nom || c.email).join(", ")}</Info>
          </dl>
        </Card>
        <Card className="p-4">
          <SectionTitle>Compte</SectionTitle>
          <dl>
            <Info titre="Dernière connexion">{jourEtHeure(compte.derniereConnexion)}</Info>
            <Info titre="E-mail confirmé">{compte.emailConfirme ? "Oui" : "Pas encore"}</Info>
            <Info titre="Mot de passe">{compte.motDePasseChoisi ? "Choisi" : "Pas encore choisi"}</Info>
            <Info titre="État">{compte.suspenduLe ? <span className="text-danger">Suspendu</span> : "Actif"}</Info>
          </dl>
        </Card>
        <Card className="p-4">
          <SectionTitle>Abonnement</SectionTitle>
          <dl>
            <Info titre="Formule">
              {formule(abo.formule)}
              {abo.periodicite ? ` · ${abo.periodicite === "annuel" ? "à l'année" : "au mois"}` : ""}
            </Info>
            <Info titre="État">{abo.paiementRefuseLe ? <span className="text-danger">Paiement refusé le {jour(abo.paiementRefuseLe)}</span> : abo.resiliationDemandeeLe ? "Résiliation programmée" : (STATUTS_ABO[abo.statut] ?? abo.statut)}</Info>
            {abo.depuis ? <Info titre="Depuis le">{jour(abo.depuis)}</Info> : null}
            {abo.periodeFin ? <Info titre={abo.resiliationDemandeeLe ? "Accès Pro jusqu'au" : "Prochaine échéance"}>{jour(abo.periodeFin)}</Info> : null}
            {abo.resiliationDemandeeLe ? <Info titre="Résiliation demandée le">{jour(abo.resiliationDemandeeLe)}</Info> : null}
            <Info titre="Code promo">{abo.codePromo ?? "Aucun"}</Info>
          </dl>
          <p className="pt-3 text-[14px] font-semibold">Factures Stripe</p>
          {abo.factures.length === 0 ? (
            <p className="text-[15px] text-muted">Aucune facture.</p>
          ) : (
            <ul aria-label="Factures" className="flex flex-col">
              {abo.factures.map((f) => (
                <li key={f.numero} className="flex justify-between gap-3 border-b border-line py-2 text-[15px] last:border-b-0">
                  <span>
                    {f.numero} · {jour(f.emiseLe)}
                  </span>
                  <span className="font-semibold">{f.ht.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € HT</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-4">
          <SectionTitle>Site</SectionTitle>
          {site ? (
            <dl>
              <Info titre="Adresse">
                <a href={`/e/${site.adresse}`} target="_blank" rel="noreferrer" className="break-all text-accent-text underline">
                  /e/{site.adresse}
                </a>
              </Info>
              <Info titre="État">{site.masque ? <span className="text-danger">Masqué par la modération</span> : site.enLigne ? "En ligne" : site.publieUneFois ? "Hors ligne (déjà publié)" : "Jamais publié"}</Info>
              {site.publieLe ? <Info titre="Publié le">{jour(site.publieLe)}</Info> : null}
            </dl>
          ) : (
            <p className="text-[15px] text-muted">Pas encore de site.</p>
          )}
        </Card>
      </div>

      <Card className="p-4">
        <SectionTitle>Remontées ({data.remontees.length})</SectionTitle>
        <Remontees remontees={data.remontees} />
      </Card>

      <Note key={data.note?.modifieLe ?? "vide"} id={id} note={data.note} onFait={reload} />

      <Actions id={id} fiche={data} onFait={reload} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle>Derniers quantitatifs ({activite.listes})</SectionTitle>
          <Liste vide="Aucun quantitatif." lignes={data.quantitatifs.map((x) => ({ cle: x.id, gauche: x.titre || "Sans titre", droite: `${jour(x.le)}${x.archive ? " · archivé" : ""}` }))} />
        </Card>
        <Card className="p-4">
          <SectionTitle>Demandes aux négoces ({activite.demandes})</SectionTitle>
          <Liste vide="Aucune demande." lignes={data.demandesNegoces.map((x) => ({ cle: x.id, gauche: x.titre, droite: `${jour(x.le)} · ${x.negoces} négoce${x.negoces > 1 ? "s" : ""}, ${x.reponses} réponse${x.reponses > 1 ? "s" : ""}` }))} />
        </Card>
        <Card className="p-4">
          <SectionTitle>Groupé ({activite.besoinsGroupes})</SectionTitle>
          <Liste vide="Aucune participation." lignes={data.groupe.map((x) => ({ cle: x.id, gauche: `${x.article} · ${x.quantite.toLocaleString("fr-FR")}`, droite: `${x.session ? `session du ${jour(x.session)}` : jour(x.le)}${x.statut === "retire" ? " · retiré" : ""}` }))} />
        </Card>
        <Card className="p-4">
          <SectionTitle>Messages envoyés par Mobiiz</SectionTitle>
          <Liste vide="Aucun message." lignes={data.messages.map((x, i) => ({ cle: `${x.le}-${i}`, gauche: x.objet, droite: `${x.canal === "email" ? "E-mail" : "Cloche"} · ${jourEtHeure(x.le)}` }))} />
        </Card>
      </div>

      <Card className="p-4">
        <SectionTitle>Journal des gestes</SectionTitle>
        <Liste vide="Aucun geste de support." lignes={data.gestes.map((g, i) => ({ cle: `${g.le}-${i}`, gauche: GESTES[g.action] ?? g.action, droite: `${jourEtHeure(g.le)} · ${g.par}` }))} />
      </Card>
    </>
  );
}

function Liste({ lignes, vide }: { lignes: { cle: string; gauche: string; droite: string }[]; vide: string }) {
  if (lignes.length === 0) return <p className="text-[15px] text-muted">{vide}</p>;
  return (
    <ul className="flex flex-col">
      {lignes.map((l) => (
        <li key={l.cle} className="flex flex-col border-b border-line py-2 last:border-b-0">
          <span className="text-[15px] font-semibold break-words">{l.gauche}</span>
          <span className="text-[14px] text-muted">{l.droite}</span>
        </li>
      ))}
    </ul>
  );
}

function Remontees({ remontees }: { remontees: Remontee[] }) {
  if (remontees.length === 0) return <p className="text-[15px] text-muted">Aucun signalement ni erreur.</p>;
  return (
    <ul aria-label="Remontées" className="flex flex-col">
      {remontees.map((r) => (
        <li key={`${r.type}-${r.id}`} className="flex flex-col gap-1 border-b border-line py-3 last:border-b-0">
          <span className="flex flex-wrap items-center gap-2 text-[14px] text-muted">
            <span className={`rounded-full border px-2.5 py-0.5 text-[13px] font-bold ${ETATS[r.etat].classe}`}>{ETATS[r.etat].texte}</span>
            <span className="font-semibold text-ink">{r.type === "signalement" ? "Signalement" : (SORTES[r.sorte ?? ""] ?? "Erreur")}</span>
            <span>{jourEtHeure(r.le)}</span>
            {r.nombre > 1 ? <span>· {r.nombre} fois depuis le {jour(r.premiereLe ?? r.le)}</span> : null}
          </span>
          <span className="text-[14px] break-all text-muted">Écran : {r.page}</span>
          <span className="text-[15px] break-words whitespace-pre-wrap">{r.texte}</span>
          {r.prevenuLe ? <span className="text-[14px] text-ok">Artisan prévenu le {jourEtHeure(r.prevenuLe)}</span> : null}
          <Link href={r.type === "signalement" ? `/admin/signalements?id=${r.id}` : `/admin/signalements?vue=erreurs`} className="min-h-11 self-start pt-2 text-[15px] font-semibold text-accent-text underline">
            {r.type === "signalement" ? "Ouvrir le signalement" : "Voir les erreurs techniques"}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Note({ id, note, onFait }: { id: string; note: Fiche["note"]; onFait: () => void }) {
  const [texte, setTexte] = useState(note?.texte ?? "");
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const change = texte.trim() !== (note?.texte ?? "").trim();
  async function enregistrer() {
    setEnvoi(true);
    setMessage(null);
    try {
      await api(`/v1/admin/vue/artisans/${encodeURIComponent(id)}/note`, { method: "POST", body: { texte: texte.trim() } });
      setMessage({ ok: true, texte: "Enregistré." });
      onFait();
    } catch (e) {
      setMessage({ ok: false, texte: messageErreur(e) });
    } finally {
      setEnvoi(false);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Note interne</SectionTitle>
      <label htmlFor="note-interne" className="text-[14px] text-muted">
        Visible seulement par l&apos;admin, jamais par l&apos;artisan. Par exemple : « appelé le 12, problème de logo ».
      </label>
      <textarea {...TEXTE_LIBRE} id="note-interne" value={texte} onChange={(e) => setTexte(e.target.value)} rows={4} maxLength={4000} className={`${INPUT} py-3`} />
      {note ? (
        <p className="text-[14px] text-muted">
          Modifiée le {jourEtHeure(note.modifieLe)} par {note.modifiePar}
        </p>
      ) : null}
      <BarreEnregistrer change={change} pending={envoi} message={message} onClick={() => void enregistrer()}>
        Enregistrer la note
      </BarreEnregistrer>
    </Card>
  );
}

function Actions({ id, fiche, onFait }: { id: string; fiche: Fiche; onFait: () => void }) {
  const [envoi, setEnvoi] = useState<Action | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const { compte, site } = fiche;
  const boutons: { action: Action; texte: string; possible: boolean; pourquoi?: string }[] = [
    { action: "lien_mot_de_passe", texte: "Renvoyer « Choisis ton mot de passe »", possible: !!compte.email && !compte.suspenduLe, pourquoi: compte.suspenduLe ? "Compte suspendu." : "Aucune adresse e-mail." },
    { action: "email_confirmation", texte: "Renvoyer l'e-mail de confirmation", possible: !!compte.email && !compte.emailConfirme, pourquoi: "Son adresse est déjà confirmée." },
    site?.enLigne
      ? { action: "depublier_site", texte: "Dépublier son site", possible: true }
      : { action: "republier_site", texte: "Republier son site", possible: !!site?.publieUneFois && !site.masque, pourquoi: !site ? "Pas encore de site." : site.masque ? "Site masqué par la modération." : "Jamais publié : rien à remettre en ligne." },
    compte.suspenduLe ? { action: "reactiver", texte: "Réactiver le compte", possible: true } : { action: "suspendre", texte: "Suspendre le compte", possible: true },
  ];
  async function agir(action: Action) {
    if (!window.confirm(CONFIRMATIONS[action])) return;
    setEnvoi(action);
    setMessage(null);
    try {
      const r = await api<{ phrase: string }>(`/v1/admin/vue/artisans/${encodeURIComponent(id)}/support`, { method: "POST", body: { action } });
      setMessage({ ok: true, texte: r.phrase });
      onFait();
    } catch (e) {
      setMessage({ ok: false, texte: messageErreur(e) });
    } finally {
      setEnvoi(null);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Actions de support</SectionTitle>
      <p className="text-[14px] text-muted">Chaque geste se confirme et est noté dans le journal ci-dessous.</p>
      <div className="flex flex-col gap-2">
        {boutons.map((b) => (
          <div key={b.action} className="flex flex-col gap-1">
            <Button variant={b.action === "suspendre" ? "secondary" : "ink"} className="self-start" pending={envoi === b.action} disabled={!b.possible || envoi !== null} onClick={() => void agir(b.action)}>
              {b.texte}
            </Button>
            {!b.possible && b.pourquoi ? <span className="text-[14px] text-muted">{b.pourquoi}</span> : null}
          </div>
        ))}
      </div>
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${message.ok ? "text-ok" : "text-danger"}`}>
          {message.texte}
        </p>
      ) : null}
    </Card>
  );
}
