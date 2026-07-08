import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Button, Card, Input } from "@/components/ui";

const SOCIAL_LABELS: Record<string, { label: string; colorClass: string }> = {
  instagram: { label: "Instagram", colorClass: "text-copper" },
  whatsapp: { label: "WhatsApp", colorClass: "text-ice" },
  facebook: { label: "Facebook", colorClass: "text-lime" },
  tiktok: { label: "TikTok", colorClass: "text-frost" },
};

export function SettingsPage() {
  const [shippingDraft, setShippingDraft] = useState("0");
  const [socialDraft, setSocialDraft] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from("settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setShippingDraft(String(data.shipping_cost ?? 0));
          setSocialDraft((data.socials as Record<string, string>) ?? {});
        }
        setLoading(false);
      });
  }, []);

  async function saveShipping() {
    const value = Number(shippingDraft) || 0;
    const { error } = await supabase.from("settings").update({ shipping_cost: value }).eq("id", 1);
    if (error) return toast.error("Error: " + error.message);
    toast.success("Costo de envío actualizado");
  }

  async function saveSocials() {
    const { error } = await supabase.from("settings").update({ socials: socialDraft }).eq("id", 1);
    if (error) return toast.error("Error: " + error.message);
    toast.success("Links guardados");
  }

  if (loading) return <p className="text-sm text-muted-foreground">Cargando…</p>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-display mb-3 text-lg text-ice">COSTO DE ENVÍO</h2>
        <Card className="flex items-center gap-2">
          <span className="font-mono">$</span>
          <Input type="number" min={0} value={shippingDraft} onChange={(e) => setShippingDraft(e.target.value)} />
          <Button onClick={saveShipping}>
            <Save className="h-3.5 w-3.5" /> Guardar
          </Button>
        </Card>
      </div>

      <div>
        <h2 className="font-display mb-3 text-lg text-ice">LINKS DE REDES</h2>
        <Card className="space-y-2">
          {Object.entries(SOCIAL_LABELS).map(([key, meta]) => (
            <div key={key} className="flex items-center gap-2">
              <span className={`w-24 text-xs font-semibold ${meta.colorClass}`}>{meta.label}</span>
              <Input placeholder="https://…" value={socialDraft[key] || ""} onChange={(e) => setSocialDraft({ ...socialDraft, [key]: e.target.value })} />
            </div>
          ))}
          <Button onClick={saveSocials}>
            <Save className="h-3.5 w-3.5" /> Guardar links
          </Button>
        </Card>
      </div>
    </div>
  );
}
