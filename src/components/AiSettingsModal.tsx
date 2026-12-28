import { useEffect, useState } from 'react';
import {
  clearAiConfig,
  loadAiConfig,
  saveAiConfig,
  testGeminiConnection,
} from '../core/narrator/GeminiNarrator';

interface AiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onConfigChange: () => void;
}

export default function AiSettingsModal({
  open,
  onClose,
  onConfigChange,
}: AiSettingsModalProps) {
  const [enabled, setEnabled] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-2.5-flash');
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    const cfg = loadAiConfig();
    setEnabled(cfg.enabled);
    setApiKey(cfg.apiKey);
    setModel(cfg.model);
    setStatus(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const msg = await testGeminiConnection({ enabled: true, apiKey, model });
      setStatus({ kind: 'ok', msg });
    } catch (err) {
      setStatus({
        kind: 'err',
        msg: err instanceof Error ? err.message : 'Falha ao testar conexão com o Gemini.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    saveAiConfig({ enabled, apiKey, model });
    onConfigChange();
    onClose();
  };

  const handleClear = () => {
    clearAiConfig();
    setEnabled(false);
    setApiKey('');
    setModel('gemini-2.5-flash');
    setStatus({ kind: 'ok', msg: 'Chave removida. O jogo voltou ao Mini-RAG offline.' });
    onConfigChange();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-settings-title"
        className="surface-panel animate-fade-in w-full max-w-lg space-y-5 rounded-2xl p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[rgba(236,224,200,0.1)] pb-3">
          <div>
            <div className="font-mono-code text-[10px] uppercase tracking-[0.16em] text-[#d6a354]">
              Inteligência do Mestre
            </div>
            <h2
              id="ai-settings-title"
              className="mt-0.5 font-serif-editorial text-2xl font-semibold text-[#f3efe6]"
            >
              Mini-RAG Offline &amp; Gemini IA
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="btn-ghost rounded-lg px-2.5 py-1.5 text-xs"
          >
            Fechar
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[#a8abb6]">
          Por padrão o jogo usa o <strong className="text-[#f3efe6]">Mini-RAG Offline (BM25)</strong>,
          buscando trechos do seu PDF/TXT sem gastar tokens. Se quiser narrações livres com IA real,
          ative o <strong className="text-[#d6a354]">Google Gemini</strong> com sua própria chave —
          ela fica salva <strong className="text-[#f3efe6]">apenas no cache deste navegador</strong> e
          somente os 3 trechos relevantes de cada ação são enviados na consulta.
        </p>

        <div className="space-y-4">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[rgba(236,224,200,0.12)] bg-[#121419] px-3.5 py-3">
            <div>
              <div className="text-sm font-semibold text-[#f3efe6]">Ativar narração com Gemini</div>
              <div className="text-xs text-[#767a88]">
                Se houver erro ou falta de internet, o turno cai automaticamente no modo offline.
              </div>
            </div>
            <input
              id="ai-enabled-toggle"
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#d6a354]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-[#a8abb6]">Chave de API do Gemini (local)</span>
            <input
              id="ai-api-key-input"
              type="password"
              className="field-input font-mono-code w-full rounded-xl px-3 py-2.5 text-xs"
              placeholder="AIza..."
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-[#a8abb6]">Modelo</span>
            <select
              id="ai-model-select"
              className="field-input w-full rounded-xl px-3 py-2.5 text-sm"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              <option value="gemini-2.5-flash">gemini-2.5-flash (recomendado)</option>
              <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite (mais rápido/econômico)</option>
            </select>
          </label>
        </div>

        {status && (
          <div
            role={status.kind === 'err' ? 'alert' : 'status'}
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              status.kind === 'ok'
                ? 'border-[rgba(76,159,117,0.45)] bg-[#4c9f75]/14 text-[#8bd6b1]'
                : 'border-[rgba(207,84,84,0.45)] bg-[#cf5454]/14 text-[#f4c7c7]'
            }`}
          >
            {status.msg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(236,224,200,0.1)] pt-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              id="ai-test-btn"
              disabled={testing || apiKey.trim().length < 10}
              onClick={() => void handleTest()}
              className="btn-ghost rounded-lg px-3.5 py-2 text-xs font-medium disabled:opacity-45"
            >
              {testing ? 'Testando…' : 'Testar conexão'}
            </button>
            {apiKey && (
              <button
                type="button"
                onClick={handleClear}
                className="btn-ghost rounded-lg px-3 py-2 text-xs text-[#e0b2b2]"
              >
                Remover chave
              </button>
            )}
          </div>
          <button
            type="button"
            id="ai-save-btn"
            onClick={handleSave}
            className="btn-gold rounded-lg px-5 py-2 text-xs font-semibold"
          >
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}
