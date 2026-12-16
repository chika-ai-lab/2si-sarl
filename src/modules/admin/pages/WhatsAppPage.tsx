import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { Loader2, MessageCircle, Power, PowerOff, RefreshCw, Smartphone } from "lucide-react";
import { apiClient } from "@/modules/commercial/services/apiClient";

type Statut = "ABSENTE" | "STOPPED" | "STARTING" | "SCAN_QR_CODE" | "WORKING" | "FAILED";

interface EtatSession {
  fournisseur: string | null;
  gerable: boolean;
  statut: Statut | null;
  numero: string | null;
  nom: string | null;
}

const LIBELLES: Record<Statut, { texte: string; classe: string }> = {
  WORKING:      { texte: "Connecté",            classe: "bg-green-100 text-green-800 border-green-200" },
  SCAN_QR_CODE: { texte: "En attente du scan",  classe: "bg-amber-100 text-amber-800 border-amber-200" },
  STARTING:     { texte: "Démarrage…",          classe: "bg-blue-100 text-blue-800 border-blue-200" },
  STOPPED:      { texte: "Déconnecté",          classe: "bg-muted text-muted-foreground" },
  ABSENTE:      { texte: "Jamais connecté",     classe: "bg-muted text-muted-foreground" },
  FAILED:       { texte: "QR code expiré",      classe: "bg-red-100 text-red-800 border-red-200" },
};

/** +221 77 123 45 67 */
const formaterNumero = (n: string) =>
  n.startsWith("221") && n.length === 12
    ? `+221 ${n.slice(3, 5)} ${n.slice(5, 8)} ${n.slice(8, 10)} ${n.slice(10)}`
    : `+${n}`;

/**
 * Le numéro WhatsApp qui envoie les messages de l'application (codes de mot de
 * passe, campagnes). Il se relie en scannant un QR code avec le téléphone,
 * comme WhatsApp Web, et se délie d'ici.
 */
export default function WhatsAppPage() {
  const qc = useQueryClient();

  const { data: etat, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["whatsapp-session"],
    queryFn: () => apiClient.get<EtatSession>("/whatsapp/session"),
    // Pendant l'attente du scan ou le démarrage, l'état bouge : on le suit de près.
    refetchInterval: (q) => {
      const s = q.state.data?.statut;
      return s === "SCAN_QR_CODE" || s === "STARTING" ? 3000 : false;
    },
  });

  const attenteScan = etat?.statut === "SCAN_QR_CODE";
  const { data: qr } = useQuery({
    queryKey: ["whatsapp-qr"],
    queryFn: () => apiClient.get<{ qr: { mimetype: string; data: string } | null }>("/whatsapp/session/qr"),
    enabled: attenteScan,
    // WhatsApp renouvelle le QR code toutes les vingt secondes environ.
    refetchInterval: attenteScan ? 15000 : false,
  });

  const action = useMutation({
    mutationFn: (quoi: "connecter" | "deconnecter") => apiClient.post<EtatSession>(`/whatsapp/session/${quoi}`),
    onSuccess: (e) => {
      qc.setQueryData(["whatsapp-session"], e);
      qc.invalidateQueries({ queryKey: ["whatsapp-qr"] });
    },
    onError: (err: Error) => toast({ title: "Action impossible", description: err.message, variant: "destructive" }),
  });

  const statut = etat?.statut ?? null;
  const libelle = statut ? LIBELLES[statut] : null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">WhatsApp</h2>
        <p className="text-muted-foreground">
          Le numéro qui envoie les messages de l'application : codes de mot de passe et campagnes.
        </p>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-green-600" />
              Compte d'envoi
            </span>
            <Button variant="ghost" size="sm" onClick={() => refetch()} disabled={isFetching} aria-label="Actualiser">
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            </Button>
          </CardTitle>
          <CardDescription>
            Le premier affichage peut prendre une quinzaine de secondes : le service se réveille à la demande.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {isLoading && <Skeleton className="h-20 w-full" />}

          {isError && (
            <p className="text-sm text-destructive">Le service WhatsApp ne répond pas. Réessayez dans un instant.</p>
          )}

          {etat && !etat.gerable && (
            <p className="text-sm text-muted-foreground">
              Les messages partent actuellement par <strong>{etat.fournisseur ?? "aucun fournisseur"}</strong> :
              le compte se gère chez ce fournisseur, pas ici.
            </p>
          )}

          {etat?.gerable && libelle && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant="outline" className={libelle.classe}>{libelle.texte}</Badge>
                {etat.numero && (
                  <span className="flex items-center gap-1.5 text-sm">
                    <Smartphone className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium tabular-nums">{formaterNumero(etat.numero)}</span>
                    {etat.nom && <span className="text-muted-foreground">· {etat.nom}</span>}
                  </span>
                )}
              </div>

              {statut === "SCAN_QR_CODE" && (
                <div className="flex flex-col sm:flex-row gap-5 items-start">
                  <div className="shrink-0 rounded-lg border bg-white p-3">
                    {qr?.qr ? (
                      <img
                        src={`data:${qr.qr.mimetype};base64,${qr.qr.data}`}
                        alt="QR code à scanner avec WhatsApp"
                        className="h-56 w-56"
                      />
                    ) : (
                      <div className="h-56 w-56 flex items-center justify-center">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                      </div>
                    )}
                  </div>
                  <ol className="text-sm space-y-2 list-decimal pl-4">
                    <li>Sur le téléphone du numéro dédié, ouvrez <strong>WhatsApp</strong>.</li>
                    <li>Menu <strong>⋮</strong> ou <strong>Réglages</strong> → <strong>Appareils connectés</strong>.</li>
                    <li><strong>Connecter un appareil</strong>, puis visez ce QR code.</li>
                    <li className="text-muted-foreground list-none -ml-4 pt-1">
                      Le code se renouvelle tout seul ; la page passe à « Connecté » dès le scan.
                    </li>
                  </ol>
                </div>
              )}

              {statut === "FAILED" && (
                <p className="text-sm text-muted-foreground">
                  Le QR code a expiré sans être scanné (il reste valable environ deux minutes), ou le compte a
                  été délié depuis le téléphone. Cliquez sur « Connecter un numéro » pour en afficher un nouveau.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                {(statut === "ABSENTE" || statut === "STOPPED" || statut === "FAILED") && (
                  <Button onClick={() => action.mutate("connecter")} disabled={action.isPending}>
                    {action.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Power className="h-4 w-4 mr-2" />}
                    Connecter un numéro
                  </Button>
                )}

                {(statut === "WORKING" || statut === "SCAN_QR_CODE" || statut === "STARTING") && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" disabled={action.isPending}>
                        <PowerOff className="h-4 w-4 mr-2" />
                        {statut === "WORKING" ? "Déconnecter le numéro" : "Annuler"}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          {statut === "WORKING" ? "Déconnecter ce numéro ?" : "Annuler la connexion ?"}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          {statut === "WORKING"
                            ? "Plus aucun message WhatsApp ne partira (codes de mot de passe, campagnes) tant qu'un numéro n'aura pas été reconnecté."
                            : "Le QR code ne sera plus affiché. Vous pourrez relancer la connexion à tout moment."}
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Retour</AlertDialogCancel>
                        <AlertDialogAction onClick={() => action.mutate("deconnecter")}>
                          {statut === "WORKING" ? "Déconnecter" : "Annuler la connexion"}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
