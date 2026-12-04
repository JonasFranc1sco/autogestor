import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  IconAlertTriangle,
  IconCertificate,
  IconCheck,
  IconFileInvoice,
  IconLoader2,
  IconShieldCheck,
  IconUpload,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { FormField, FormSelect } from "@/components/ui/form";
import {
  FISCAL_ENVIRONMENT_LABELS,
  FISCAL_PROVIDER_LABELS,
  generateMockFiscalCertificate,
  getFiscalConfig,
  TAX_REGIME_LABELS,
  updateFiscalConfig,
  uploadFiscalCertificate,
  type FiscalEnvironment,
  type FiscalProviderType,
  type TaxRegime,
  type WorkshopFiscalConfig,
} from "@/services/fiscal.service";
import { extractApiErrorMessage } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";

export function FiscalSettings() {
  const [config, setConfig] = useState<WorkshopFiscalConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [isEnabled, setIsEnabled] = useState(false);
  const [environment, setEnvironment] = useState<FiscalEnvironment>("HOMOLOGATION");
  const [provider, setProvider] = useState<FiscalProviderType>("MOCK");
  const [nfeProvider, setNfeProvider] = useState<string>("");
  const [nfceProvider, setNfceProvider] = useState<string>("");
  const [nfseProvider, setNfseProvider] = useState<string>("");

  const [legalName, setLegalName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [stateRegistration, setStateRegistration] = useState("");
  const [municipalRegistration, setMunicipalRegistration] = useState("");
  const [cnae, setCnae] = useState("");
  const [taxRegime, setTaxRegime] = useState<TaxRegime>("SIMPLES_NACIONAL");

  const [nfeSeries, setNfeSeries] = useState("1");
  const [nfeNextNumber, setNfeNextNumber] = useState("1");
  const [nfceSeries, setNfceSeries] = useState("1");
  const [nfceNextNumber, setNfceNextNumber] = useState("1");
  const [nfseRpsSeries, setNfseRpsSeries] = useState("RPS");
  const [nfseNextRpsNumber, setNfseNextRpsNumber] = useState("1");

  const [cscId, setCscId] = useState("");
  const [cscToken, setCscToken] = useState("");

  const [certFile, setCertFile] = useState<File | null>(null);
  const [certPassword, setCertPassword] = useState("");
  const [uploadingCert, setUploadingCert] = useState(false);

  function hydrate(data: WorkshopFiscalConfig) {
    setConfig(data);
    setIsEnabled(data.is_enabled);
    setEnvironment(data.environment);
    setProvider(data.provider);
    setNfeProvider(data.nfe_provider ?? "");
    setNfceProvider(data.nfce_provider ?? "");
    setNfseProvider(data.nfse_provider ?? "");
    setLegalName(data.legal_name ?? "");
    setTradeName(data.trade_name ?? "");
    setStateRegistration(data.state_registration ?? "");
    setMunicipalRegistration(data.municipal_registration ?? "");
    setCnae(data.cnae ?? "");
    setTaxRegime(data.tax_regime);
    setNfeSeries(String(data.nfe_series));
    setNfeNextNumber(String(data.nfe_next_number));
    setNfceSeries(String(data.nfce_series));
    setNfceNextNumber(String(data.nfce_next_number));
    setNfseRpsSeries(data.nfse_rps_series || "RPS");
    setNfseNextRpsNumber(String(data.nfse_next_rps_number));
    setCscId(data.csc_id ?? "");
    setCscToken("");
  }

  useEffect(() => {
    getFiscalConfig()
      .then(hydrate)
      .catch((error) => {
        toast.error(extractApiErrorMessage(error, "Não foi possível carregar as configurações fiscais."));
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const updated = await updateFiscalConfig({
        is_enabled: isEnabled,
        environment,
        provider,
        nfe_provider: (nfeProvider || null) as FiscalProviderType | null,
        nfce_provider: (nfceProvider || null) as FiscalProviderType | null,
        nfse_provider: (nfseProvider || null) as FiscalProviderType | null,
        legal_name: legalName.trim(),
        trade_name: tradeName.trim(),
        state_registration: stateRegistration.trim() || null,
        municipal_registration: municipalRegistration.trim() || null,
        cnae: cnae.trim() || null,
        tax_regime: taxRegime,
        nfe_series: Math.max(1, Number.parseInt(nfeSeries, 10) || 1),
        nfe_next_number: Math.max(1, Number.parseInt(nfeNextNumber, 10) || 1),
        nfce_series: Math.max(1, Number.parseInt(nfceSeries, 10) || 1),
        nfce_next_number: Math.max(1, Number.parseInt(nfceNextNumber, 10) || 1),
        nfse_rps_series: nfseRpsSeries.trim() || "RPS",
        nfse_next_rps_number: Math.max(1, Number.parseInt(nfseNextRpsNumber, 10) || 1),
        csc_id: cscId.trim() || null,
        ...(cscToken.trim() ? { csc_token: cscToken.trim() } : {}),
      });
      hydrate(updated);
      toast.success("Configurações fiscais salvas com sucesso.");
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível salvar as configurações fiscais."));
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadCertificate() {
    if (!certFile) {
      toast.error("Selecione o arquivo do certificado (.pfx ou .p12).");
      return;
    }
    if (!certPassword.trim()) {
      toast.error("Informe a senha do certificado digital.");
      return;
    }
    setUploadingCert(true);
    try {
      const updated = await uploadFiscalCertificate(certFile, certPassword);
      hydrate(updated);
      setCertFile(null);
      setCertPassword("");
      toast.success("Certificado Digital A1 validado e salvo.");
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível enviar o certificado."));
    } finally {
      setUploadingCert(false);
    }
  }

  async function handleGenerateMockCertificate() {
    setUploadingCert(true);
    try {
      const updated = await generateMockFiscalCertificate();
      hydrate(updated);
      toast.success("Certificado simulado (Mock) ativado para testes.");
    } catch (error) {
      toast.error(extractApiErrorMessage(error, "Não foi possível gerar o certificado simulado."));
    } finally {
      setUploadingCert(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-muted-foreground">
        <IconLoader2 size={18} className="animate-spin" /> Carregando configurações fiscais...
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* AVISOS DE PRÉ-REQUISITOS DA OFICINA */}
      {config && (!config.workshop_cnpj || !config.workshop_has_address) && (
        <div className="flex items-start gap-3 rounded-xl border border-status-waiting/30 bg-status-waiting/10 p-4 text-sm text-status-waiting">
          <IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">Complete os dados cadastrais da oficina</p>
            <p className="mt-0.5 text-xs opacity-90">
              {!config.workshop_cnpj && "Cadastre o CNPJ na aba Dados da oficina. "}
              {!config.workshop_has_address && "Cadastre o endereço completo na aba Dados da oficina."}
            </p>
          </div>
        </div>
      )}

      {/* ATIVAÇÃO, AMBIENTE E PROVEDOR */}
      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <IconFileInvoice size={18} /> Emissão Fiscal (NF-e, NFC-e e NFS-e)
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Camada fiscal própria da oficina — configure o provedor padrão ou provedores separados por tipo de nota.
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-border"
            />
            Emissão fiscal ativa
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormSelect
            label="Provedor fiscal padrão"
            value={provider}
            onChange={(e) => setProvider(e.target.value as FiscalProviderType)}
          >
            {(Object.keys(FISCAL_PROVIDER_LABELS) as FiscalProviderType[]).map((key) => (
              <option key={key} value={key} disabled={key !== "MOCK"}>
                {FISCAL_PROVIDER_LABELS[key]}
              </option>
            ))}
          </FormSelect>

          <FormSelect
            label="Ambiente"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as FiscalEnvironment)}
          >
            {(Object.keys(FISCAL_ENVIRONMENT_LABELS) as FiscalEnvironment[]).map((key) => (
              <option key={key} value={key}>
                {FISCAL_ENVIRONMENT_LABELS[key]}
              </option>
            ))}
          </FormSelect>
        </div>

        <details className="mt-4 rounded-xl border border-border/60 bg-background/40 p-3.5">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
            Configuração avançada: provedor específico por tipo de documento (opcional)
          </summary>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormSelect
              label="Provedor NF-e"
              optional
              value={nfeProvider}
              onChange={(e) => setNfeProvider(e.target.value)}
            >
              <option value="">Usar provedor padrão</option>
              <option value="MOCK">Simulador local (Mock)</option>
            </FormSelect>
            <FormSelect
              label="Provedor NFC-e"
              optional
              value={nfceProvider}
              onChange={(e) => setNfceProvider(e.target.value)}
            >
              <option value="">Usar provedor padrão</option>
              <option value="MOCK">Simulador local (Mock)</option>
            </FormSelect>
            <FormSelect
              label="Provedor NFS-e"
              optional
              value={nfseProvider}
              onChange={(e) => setNfseProvider(e.target.value)}
            >
              <option value="">Usar provedor padrão</option>
              <option value="MOCK">Simulador local (Mock)</option>
            </FormSelect>
          </div>
        </details>
      </section>

      {/* DADOS DO EMITENTE E TRIBUTAÇÃO */}
      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-6">
        <h3 className="mb-4 text-sm font-semibold">Dados do Emitente e Tributação</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            label="Razão Social"
            value={legalName}
            onChange={(e) => setLegalName(e.target.value)}
            placeholder="Ex.: Auto Mecânica Modelo LTDA"
          />
          <FormField
            label="Nome Fantasia"
            optional
            value={tradeName}
            onChange={(e) => setTradeName(e.target.value)}
            placeholder="Ex.: Oficina Modelo"
          />
          <FormSelect
            label="Regime tributário"
            value={taxRegime}
            onChange={(e) => setTaxRegime(e.target.value as TaxRegime)}
          >
            {(Object.keys(TAX_REGIME_LABELS) as TaxRegime[]).map((key) => (
              <option key={key} value={key}>
                {TAX_REGIME_LABELS[key]}
              </option>
            ))}
          </FormSelect>
          <FormField
            label="CNAE principal"
            optional
            value={cnae}
            onChange={(e) => setCnae(e.target.value)}
            placeholder="Ex.: 4520-0/01"
          />
          <FormField
            label="Inscrição Estadual (IE)"
            optional
            value={stateRegistration}
            onChange={(e) => setStateRegistration(e.target.value)}
            placeholder="Obrigatória para NF-e e NFC-e"
          />
          <FormField
            label="Inscrição Municipal (IM)"
            optional
            value={municipalRegistration}
            onChange={(e) => setMunicipalRegistration(e.target.value)}
            placeholder="Obrigatória para NFS-e"
          />
        </div>
      </section>

      {/* SÉRIES, NUMERAÇÃO E CSC */}
      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-6">
        <h3 className="mb-4 text-sm font-semibold">Numeração e Credenciais (NF-e, NFC-e e NFS-e)</h3>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <FormField
            label="Série NF-e"
            type="number"
            min={1}
            value={nfeSeries}
            onChange={(e) => setNfeSeries(e.target.value)}
          />
          <FormField
            label="Próx. Nº NF-e"
            type="number"
            min={1}
            value={nfeNextNumber}
            onChange={(e) => setNfeNextNumber(e.target.value)}
          />
          <FormField
            label="Série NFC-e"
            type="number"
            min={1}
            value={nfceSeries}
            onChange={(e) => setNfceSeries(e.target.value)}
          />
          <FormField
            label="Próx. Nº NFC-e"
            type="number"
            min={1}
            value={nfceNextNumber}
            onChange={(e) => setNfceNextNumber(e.target.value)}
          />
          <FormField
            label="Série RPS (NFS-e)"
            value={nfseRpsSeries}
            onChange={(e) => setNfseRpsSeries(e.target.value)}
            placeholder="RPS"
          />
          <FormField
            label="Próx. Nº RPS"
            type="number"
            min={1}
            value={nfseNextRpsNumber}
            onChange={(e) => setNfseNextRpsNumber(e.target.value)}
          />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border/60 pt-4 sm:grid-cols-2">
          <FormField
            label="ID do CSC (NFC-e)"
            optional
            value={cscId}
            onChange={(e) => setCscId(e.target.value)}
            placeholder="Ex.: 000001"
          />
          <FormField
            label={config?.has_csc_token ? "Código CSC (já cadastrado — preencha para substituir)" : "Código CSC (NFC-e)"}
            optional
            type="password"
            value={cscToken}
            onChange={(e) => setCscToken(e.target.value)}
            placeholder={config?.has_csc_token ? "••••••••••••" : "Token fornecido pela SEFAZ"}
          />
        </div>

        <div className="mt-6 flex justify-end">
          <Button onClick={() => void handleSave()} loading={saving}>
            Salvar configurações fiscais
          </Button>
        </div>
      </section>

      {/* CERTIFICADO DIGITAL A1 */}
      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <IconCertificate size={18} /> Certificado Digital A1 (.pfx / .p12)
          </h3>
          {config?.has_certificate && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                config.certificate_valid
                  ? "bg-status-done/10 text-status-done"
                  : "bg-status-cancelled/10 text-status-cancelled"
              }`}
            >
              {config.certificate_valid ? <IconShieldCheck size={14} /> : <IconAlertTriangle size={14} />}
              {config.certificate_valid ? "Certificado válido" : "Certificado vencido"}
            </span>
          )}
        </div>

        {config?.has_certificate ? (
          <div className="mb-4 rounded-xl border border-border/70 bg-muted/20 p-3.5 text-xs space-y-1">
            <p className="font-medium text-foreground">{config.certificate_subject}</p>
            <p className="text-muted-foreground">
              Arquivo: {config.certificate_filename ?? "—"} · Validade até{" "}
              {config.certificate_expires_at ? formatDateTime(config.certificate_expires_at) : "—"}
            </p>
          </div>
        ) : (
          <p className="mb-4 text-xs text-muted-foreground">
            Nenhum certificado enviado ainda. No modo Simulador (Mock) você pode enviar qualquer arquivo `.pfx` ou ativar um certificado simulado com 1 clique.
          </p>
        )}

        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
              Arquivo do certificado (.pfx / .p12)
            </label>
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm transition-colors hover:bg-muted">
              <IconUpload size={15} className="shrink-0 text-muted-foreground" />
              <span className="truncate text-xs">
                {certFile ? certFile.name : "Selecionar arquivo..."}
              </span>
              <input
                type="file"
                accept=".pfx,.p12"
                className="hidden"
                onChange={(e) => setCertFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <FormField
            label="Senha do certificado"
            type="password"
            value={certPassword}
            onChange={(e) => setCertPassword(e.target.value)}
            placeholder="••••••••"
          />

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleUploadCertificate()}
              loading={uploadingCert}
              className="h-10"
            >
              <IconCheck size={15} /> Enviar A1
            </Button>

            {provider === "MOCK" && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleGenerateMockCertificate()}
                loading={uploadingCert}
                className="h-10"
              >
                Usar Mock
              </Button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
