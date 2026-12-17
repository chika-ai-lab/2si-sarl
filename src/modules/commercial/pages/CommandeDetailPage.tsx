import { useParams, Link, useNavigate, useLocation } from "react-router-dom";
import { useState } from "react";
import { useCommande, useChangeCommandeStatut, useDeleteCommande, useUpdateCommande } from "../hooks/useCommandes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HistoriqueTimeline } from "@/components/business/HistoriqueTimeline";
import { PaiementCommande } from "../components/PaiementCommande";
import { EditionCommandeBureau } from "../components/EditionCommandeBureau";
import { useAuth } from "@/core/auth/providers/AuthProviderV2";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  ArrowLeft, Package, User, MapPin, CreditCard, FileText, Truck,
  CheckCircle, XCircle, Clock, AlertCircle, Trash2, RefreshCw, Pencil, Eye,
} from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import type { CommandeStatut } from "../types";

const STATUT_CONFIG: Record<CommandeStatut, { label: string; color: string; icon: React.ElementType }> = {
  brouillon:  { label: "Brouillon",  color: "bg-gray-100 text-gray-700",     icon: FileText },
  en_attente: { label: "En attente", color: "bg-yellow-100 text-yellow-800",  icon: Clock },
  validee:    { label: "Validée",    color: "bg-blue-100 text-blue-800",      icon: CheckCircle },
  en_cours:   { label: "En cours",   color: "bg-purple-100 text-purple-800",  icon: RefreshCw },
  livree:     { label: "Livrée",     color: "bg-green-100 text-green-800",    icon: Truck },
  annulee:    { label: "Annulée",    color: "bg-red-100 text-red-800",        icon: XCircle },
};

const PAIEMENT_STATUT: Record<string, { label: string; color: string }> = {
  en_attente: { label: "En attente", color: "bg-yellow-100 text-yellow-800" },
  partiel:    { label: "Partiel",    color: "bg-orange-100 text-orange-800" },
  complet:    { label: "Payé",       color: "bg-green-100 text-green-800" },
};

/**
 * Doit rester le miroir de `common/commande-status.util.ts` côté serveur, qui
 * refuse désormais les transitions incohérentes.
 *
 * `expediee` et `livree` n'y figurent pas volontairement : ces deux états sont
 * posés par le bordereau de livraison, jamais demandés depuis cet écran. Les
 * proposer produirait un bouton qui échoue.
 */
const TRANSITIONS: Record<string, CommandeStatut[]> = {
  brouillon:  ["validee", "annulee"],
  validee:    ["brouillon", "en_cours", "annulee"],
  en_cours:   ["annulee"],
  expediee:   [],
  livree:     [],
  annulee:    [],
};

export default function CommandeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();

  // Seuls l'Admin et le Responsable commercial modifient une commande au bureau
  // (le serveur le vérifie aussi).
  const { user } = useAuth();
  const peutModifier = (user?.roles ?? []).some((r) =>
    ["admin", "super_admin", "responsable commercial", "responsable_commercial"].includes(r.toLowerCase().trim()),
  );

  // Détecte si on est en mode édition (URL finit par /edit)
  const isEditMode = location.pathname.endsWith("/edit") && peutModifier;

  const { data: commande, isLoading, isError } = useCommande(id!);
  const changeStatut  = useChangeCommandeStatut();
  const deleteCommande = useDeleteCommande();
  const updateCommande = useUpdateCommande();

  const [isStatutOpen,  setIsStatutOpen]  = useState(false);
  const [isDeleteOpen,  setIsDeleteOpen]  = useState(false);
  const [newStatut,     setNewStatut]     = useState<CommandeStatut | "">("");

  const handleStatutChange = () => {
    if (!newStatut || !id) return;
    changeStatut.mutate(
      { id, statut: newStatut },
      { onSuccess: () => setIsStatutOpen(false) }
    );
  };

  const handleDelete = () =>
    deleteCommande.mutate(id!, { onSuccess: () => navigate("/admin/commercial/commandes") });

  if (isLoading)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );

  if (isError || !commande)
    return (
      <div className="space-y-4">
        <Link to="/admin/commercial/commandes">
          <Button variant="outline" size="sm"><ArrowLeft className="mr-2 h-4 w-4" />Retour</Button>
        </Link>
        <Card><CardContent className="py-12 text-center text-muted-foreground">Commande introuvable.</CardContent></Card>
      </div>
    );

  const statutCfg     = STATUT_CONFIG[commande.statut] ?? STATUT_CONFIG.brouillon;
  const paiementCfg   = PAIEMENT_STATUT[commande.statutPaiement] ?? PAIEMENT_STATUT.en_attente;
  const StatusIcon    = statutCfg.icon;
  const nextStatuts   = TRANSITIONS[commande.statut] ?? [];
  const total         = commande.total ?? 0;
  const montantPaye   = commande.montantPaye ?? 0;
  const resteAPayer   = total - montantPaye;

  return (
    <>
      {/* ── Statut Dialog ── */}
      <Dialog open={isStatutOpen} onOpenChange={setIsStatutOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Changer le statut</DialogTitle></DialogHeader>
          <Select value={newStatut} onValueChange={(v) => setNewStatut(v as CommandeStatut)}>
            <SelectTrigger><SelectValue placeholder="Choisir un statut" /></SelectTrigger>
            <SelectContent>
              {nextStatuts.map((s) => (
                <SelectItem key={s} value={s}>{STATUT_CONFIG[s].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsStatutOpen(false)}>Annuler</Button>
            <Button onClick={handleStatutChange} disabled={!newStatut || changeStatut.isPending}>
              {changeStatut.isPending ? "Mise à jour..." : "Confirmer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirm ── */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer la commande ?</AlertDialogTitle>
            <AlertDialogDescription>
              La commande <strong>{commande.reference}</strong> sera définitivement supprimée.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Page ── */}
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("/admin/commercial/commandes")}
            >
              <ArrowLeft className="mr-2 h-4 w-4" />Retour à la liste
            </Button>
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-2xl font-bold font-mono">{commande.reference ?? `CMD-${id}`}</h2>
                <Badge variant="outline" className={statutCfg.color}>
                  <StatusIcon className="mr-1 h-3 w-3" />
                  {statutCfg.label}
                </Badge>
                {isEditMode && (
                  <Badge variant="outline" className="bg-amber-100 text-amber-800 border-amber-200">
                    <Pencil className="mr-1 h-3 w-3" />
                    Mode édition
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {commande.dateCommande ? new Date(commande.dateCommande).toLocaleDateString("fr-FR", {
                  year: "numeric", month: "long", day: "numeric",
                }) : "Date inconnue"}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            {/* Bouton Modifier */}
            {!isEditMode && peutModifier && (
              <Button
                variant="outline"
                onClick={() => navigate(`/admin/commercial/commandes/${id}/edit`)}
              >
                <Pencil className="mr-2 h-4 w-4" />Modifier
              </Button>
            )}
            {isEditMode && (
              <Button
                variant="outline"
                onClick={() => navigate(`/admin/commercial/commandes/${id}`)}
              >
                <Eye className="mr-2 h-4 w-4" />Voir
              </Button>
            )}
            {nextStatuts.length > 0 && (
              <Button onClick={() => setIsStatutOpen(true)}>
                <RefreshCw className="mr-2 h-4 w-4" />Changer statut
              </Button>
            )}
            {(commande.statut === "brouillon" || commande.statut === "en_attente") && (
              <Button variant="destructive" size="icon" onClick={() => setIsDeleteOpen(true)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {/* KPIs */}
        <div className="grid gap-4 md:grid-cols-4">
          <KpiCard
            icon={<Package className="h-5 w-5 text-blue-600" />}
            bg="bg-blue-100"
            label="Sous-total"
            value={formatCurrency(commande.sousTotal ?? 0)}
          />
          <KpiCard
            icon={<AlertCircle className="h-5 w-5 text-orange-500" />}
            bg="bg-orange-100"
            label="Taxe (18%)"
            value={formatCurrency(commande.taxe ?? 0)}
          />
          <KpiCard
            icon={<CreditCard className="h-5 w-5 text-green-600" />}
            bg="bg-green-100"
            label="Total"
            value={<span className="text-green-700">{formatCurrency(total)}</span>}
          />
          <KpiCard
            icon={<Clock className="h-5 w-5 text-red-500" />}
            bg="bg-red-100"
            label="Reste à payer"
            value={<span className={resteAPayer > 0 ? "text-red-600" : "text-green-600"}>{formatCurrency(resteAPayer)}</span>}
          />
        </div>

        {/* Client + Livraison + Paiement */}
        <div className="grid gap-4 md:grid-cols-3">
          {/* Client */}
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><User className="h-4 w-4 text-muted-foreground" />Client</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {commande.client ? (
                <>
                  <p className="font-semibold">{commande.client.raisonSociale || commande.client.nom}</p>
                  <p className="text-muted-foreground">{commande.client.email}</p>
                  <p className="text-muted-foreground">{commande.client.telephone}</p>
                  <Link to={`/admin/commercial/clients/${commande.clientId}`}>
                    <Button variant="outline" size="sm" className="mt-2 w-full">Voir la fiche client</Button>
                  </Link>
                </>
              ) : (
                <p className="text-muted-foreground">ID: <span className="font-mono">{commande.clientId}</span></p>
              )}
            </CardContent>
          </Card>

          {/* Livraison */}
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Truck className="h-4 w-4 text-muted-foreground" />Livraison</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Row label="Mode" value={(commande.modeLivraison ?? "retrait").replace(/_/g, " ")} />
              {commande.fraisLivraison > 0 && <Row label="Frais" value={formatCurrency(commande.fraisLivraison)} />}
              {commande.dateLivraison && (
                <Row label="Date" value={new Date(commande.dateLivraison).toLocaleDateString("fr-FR")} />
              )}
              {!commande.dateLivraison && (
                <Row label="Date" value="—" />
              )}
              <div className="flex items-start gap-2 pt-1">
                <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                <span>
                  {commande.adresseLivraison?.rue ?? "—"}, {commande.adresseLivraison?.ville ?? "—"},{" "}
                  {commande.adresseLivraison?.pays ?? "Sénégal"}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Paiement */}
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CreditCard className="h-4 w-4 text-muted-foreground" />Paiement</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Row label="Mode" value={<span className="capitalize">{commande.modePaiement ?? "virement"}</span>} />
              {(commande as any).dureePaiement && (
                <Row label="Durée" value={`${(commande as any).dureePaiement} mois`} />
              )}
              <Row
                label="Statut"
                value={<Badge variant="outline" className={paiementCfg.color}>{paiementCfg.label}</Badge>}
              />
              <Row label="Payé"     value={<span className="text-green-600 font-semibold">{formatCurrency(montantPaye)}</span>} />
              <Row label="Restant"  value={<span className={resteAPayer > 0 ? "text-red-600 font-semibold" : "text-green-600 font-semibold"}>{formatCurrency(resteAPayer)}</span>} />
              {commande.accreditif && <Row label="Accréditif" value={<span className="font-mono text-xs">{commande.accreditif}</span>} />}
            </CardContent>
          </Card>
        </div>

        {/* Lignes de commande : éditables en mode édition */}
        {isEditMode && id && (
          <EditionCommandeBureau commandeId={id} onTermine={() => navigate(`/admin/commercial/commandes/${id}`)} />
        )}
        {!isEditMode && (
        <Card>
          <CardHeader>
            <CardTitle>Articles commandés ({commande.lignes?.length ?? 0})</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produit</TableHead>
                  <TableHead className="text-right">Qté</TableHead>
                  <TableHead className="text-right">Prix unitaire</TableHead>
                  <TableHead className="text-right">Remise</TableHead>
                  <TableHead className="text-right">Sous-total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(commande.lignes ?? []).map((ligne) => (
                  <TableRow key={ligne.id}>
                    <TableCell>
                      <p className="font-medium">{ligne.produit?.nom ?? ligne.produitId}</p>
                      {ligne.produit?.reference && (
                        <p className="text-xs text-muted-foreground font-mono">{ligne.produit.reference}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-right">{ligne.quantite}</TableCell>
                    <TableCell className="text-right">{formatCurrency(ligne.prixUnitaire)}</TableCell>
                    <TableCell className="text-right">
                      {ligne.remise > 0 ? (
                        <span className="text-orange-600">-{ligne.remise}%</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-semibold">{formatCurrency(ligne.sousTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {/* Totaux */}
            <div className="mt-4 flex justify-end">
              <div className="w-72 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Sous-total</span>
                  <span>{formatCurrency(commande.sousTotal ?? 0)}</span>
                </div>
                {(commande.remise ?? 0) > 0 && (
                  <div className="flex justify-between text-orange-600">
                    <span>Remise</span>
                    <span>-{formatCurrency(commande.remise)}</span>
                  </div>
                )}
                {(commande.fraisLivraison ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Frais de livraison</span>
                    <span>{formatCurrency(commande.fraisLivraison)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">TVA (18%)</span>
                  <span>{formatCurrency(commande.taxe ?? 0)}</span>
                </div>
                <hr />
                <div className="flex justify-between text-base font-bold">
                  <span>Total</span>
                  <span>{formatCurrency(total)}</span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
        )}

        {/* Notes */}
        {commande.notes && (
          <Card>
            <CardHeader><CardTitle className="text-base">Notes</CardTitle></CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">{commande.notes}</p>
            </CardContent>
          </Card>
        )}

        {/* Encaissements — le statut de paiement se déduit d'eux, il ne se saisit pas. */}
        {id && <PaiementCommande commandeId={id} />}

        {/* Chronologie du dossier — qui a fait quoi, et quand. */}
        {id && <HistoriqueTimeline entite="commande_client" entiteId={id} />}
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function KpiCard({ icon, bg, label, value }: { icon: React.ReactNode; bg: string; label: string; value: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-3">
          <div className={`h-10 w-10 rounded-lg ${bg} flex items-center justify-center`}>{icon}</div>
          <div>
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-xl font-bold">{value}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
