import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  IconLoader2,
  IconPencil,
  IconPlus,
  IconQrcode,
  IconStar,
  IconTrash,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/layout/Dialog";
import { FormField, FormSelect } from "@/components/ui/form";
import {
  createPixAccount,
  deletePixAccount,
  getPixAccounts,
  PIX_KEY_TYPE_LABELS,
  updatePixAccount,
  type PixAccount,
  type PixKeyType,
} from "@/services/payment.service";
import { extractApiErrorMessage } from "@/lib/errors";

export function PixAccountsSettings() {
  const [accounts, setAccounts] = useState<PixAccount[]>([]);
  const [loading, setLoading] = useState(true);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PixAccount | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [bankName, setBankName] = useState("");
  const [keyType, setKeyType] = useState<PixKeyType>("CNPJ");
  const [pixKey, setPixKey] = useState("");
  const [holderName, setHolderName] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [deleteTarget, setDeleteTarget] = useState<PixAccount | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setAccounts(await getPixAccounts());
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível carregar as contas PIX."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreateDialog() {
    setEditing(null);
    setName("");
    setBankName("");
    setKeyType("CNPJ");
    setPixKey("");
    setHolderName("");
    setIsDefault(accounts.length === 0);
    setErrors({});
    setDialogOpen(true);
  }

  function openEditDialog(account: PixAccount) {
    setEditing(account);
    setName(account.name);
    setBankName(account.bank_name ?? "");
    setKeyType(account.key_type);
    setPixKey(account.pix_key);
    setHolderName(account.holder_name ?? "");
    setIsDefault(account.is_default);
    setErrors({});
    setDialogOpen(true);
  }

  async function handleSave() {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = "Informe um nome de identificação para a conta.";
    if (!pixKey.trim()) nextErrors.pix_key = "Informe a chave PIX.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      name: name.trim(),
      bank_name: bankName.trim() || null,
      key_type: keyType,
      pix_key: pixKey.trim(),
      holder_name: holderName.trim() || null,
      is_default: isDefault,
    };

    setSaving(true);
    try {
      if (editing) {
        await updatePixAccount(editing.id, payload);
        toast.success("Conta PIX atualizada.");
      } else {
        await createPixAccount(payload);
        toast.success("Conta PIX cadastrada com sucesso.");
      }
      setDialogOpen(false);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível salvar a conta PIX."));
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deletePixAccount(deleteTarget.id);
      toast.success("Conta PIX removida.");
      setDeleteTarget(null);
      await load();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível remover a conta PIX."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="max-w-4xl rounded-2xl border border-border bg-surface p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <IconQrcode size={18} /> Contas PIX
          </h2>
          <p className="text-xs text-muted-foreground">
            Cadastre as contas que recebem PIX para identificar no caixa em qual conta cada recebimento caiu.
          </p>
        </div>
        <Button type="button" onClick={openCreateDialog}>
          <IconPlus size={16} /> Nova conta PIX
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <IconLoader2 size={16} className="animate-spin" /> Carregando contas PIX...
        </div>
      ) : accounts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center">
          <p className="text-sm font-medium">Nenhuma conta PIX cadastrada</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Cadastre suas contas/chaves PIX para escolher o destino do recebimento ao finalizar uma OS.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {accounts.map((account) => (
            <div
              key={account.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border/80 bg-background/40 p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold">{account.name}</h3>
                  {account.bank_name && (
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      {account.bank_name}
                    </span>
                  )}
                  {account.is_default && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                      <IconStar size={12} /> Padrão
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  <strong>{PIX_KEY_TYPE_LABELS[account.key_type]}:</strong> {account.pix_key}
                  {account.holder_name ? ` · Titular: ${account.holder_name}` : ""}
                </p>
              </div>

              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openEditDialog(account)}
                >
                  <IconPencil size={15} /> Editar
                </Button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(account)}
                  aria-label={`Remover conta PIX ${account.name}`}
                  className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <IconTrash size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? "Editar conta PIX" : "Nova conta PIX"}
        onSubmit={() => void handleSave()}
        submitLabel={editing ? "Salvar alterações" : "Cadastrar"}
        loading={saving}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Identificação da conta"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Inter PJ, Sicredi Balcão"
              error={errors.name}
            />
            <FormField
              label="Banco / Instituição"
              optional
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="Ex: Banco Inter"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormSelect
              label="Tipo de chave"
              value={keyType}
              onChange={(e) => setKeyType(e.target.value as PixKeyType)}
            >
              {(Object.keys(PIX_KEY_TYPE_LABELS) as PixKeyType[]).map((type) => (
                <option key={type} value={type}>
                  {PIX_KEY_TYPE_LABELS[type]}
                </option>
              ))}
            </FormSelect>
            <FormField
              label="Chave PIX"
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              placeholder="Informe a chave PIX"
              error={errors.pix_key}
            />
          </div>

          <FormField
            label="Nome do titular"
            optional
            value={holderName}
            onChange={(e) => setHolderName(e.target.value)}
            placeholder="Ex: Oficina Mecânica LTDA"
          />

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            Definir como conta PIX padrão na finalização de OS
          </label>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remover conta PIX"
        onSubmit={() => void handleConfirmDelete()}
        submitLabel="Remover"
        loading={deleting}
        destructive
        maxWidth="max-w-md"
      >
        <p className="text-sm">
          Deseja remover a conta PIX <strong>{deleteTarget?.name}</strong>? Os pagamentos já
          registrados anteriormente permanecerão intactos no histórico.
        </p>
      </Dialog>
    </section>
  );
}
