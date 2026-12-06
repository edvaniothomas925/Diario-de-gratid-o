import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, LoaderCircle, Plus, Sparkles, WandSparkles, X } from "lucide-react";
import { getNeonAuthToken } from "../lib/neon-auth";

type ContentDraft = {
  kind: "article" | "mission";
  title: string;
  category: string;
  excerpt: string;
  content: string;
  description: string;
  points: number;
  selected: boolean;
};

type Props = {
  onPublished?: () => void | Promise<void>;
};

const ARTICLE_CATEGORIES = ["Ciência", "Guia", "Inspiração", "Carreira"];
const MISSION_CATEGORIES = ["Diário", "Social", "Físico", "Mental"];

async function sendRequest(body: Record<string, unknown>) {
  const token = await getNeonAuthToken(true);
  if (!token) throw new Error("Inicia sessão como administrador para usar o assistente.");

  const response = await fetch("/api/admin/content-assistant", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    credentials: "same-origin",
    cache: "no-store",
    body: JSON.stringify(body),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof result.error === "string" ? result.error : "Não foi possível concluir o pedido.");
  }
  return result;
}

export default function AdminContentAssistant({ onPublished }: Props) {
  const [instruction, setInstruction] = useState("Cria 3 missões práticas e motivadoras e 1 artigo completo sobre gratidão no dia a dia.");
  const [drafts, setDrafts] = useState<ContentDraft[]>([]);
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedCount = useMemo(() => drafts.filter((item) => item.selected).length, [drafts]);
  const selectedArticleCount = useMemo(() => drafts.filter((item) => item.selected && item.kind === "article").length, [drafts]);
  const selectedMissionCount = useMemo(() => drafts.filter((item) => item.selected && item.kind === "mission").length, [drafts]);

  const updateDraft = (index: number, changes: Partial<ContentDraft>) => {
    setDrafts((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item));
  };

  const handleGenerate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!instruction.trim()) return;

    setLoading(true);
    setError("");
    setNotice("");
    setDrafts([]);
    setSummary("");
    try {
      const result = await sendRequest({ mode: "generate", instruction: instruction.trim() });
      const generated = Array.isArray(result.items) ? result.items : [];
      if (!generated.length) throw new Error("A IA não devolveu rascunhos. Ajusta a instrução e tenta novamente.");

      setDrafts(generated.map((item: any) => ({
        kind: item.kind,
        title: item.title || "",
        category: item.category || (item.kind === "article" ? "Inspiração" : "Diário"),
        excerpt: item.excerpt || "",
        content: item.content || "",
        description: item.description || "",
        points: Number(item.points ?? 10),
        selected: true,
      })));
      setSummary(typeof result.summary === "string" ? result.summary : "Rascunhos gerados. Revê antes de publicar.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Falha ao gerar os conteúdos.");
    } finally {
      setLoading(false);
    }
  };

  const handlePublish = async () => {
    const selected = drafts.filter((item) => item.selected);
    if (!selected.length) return;

    setPublishing(true);
    setError("");
    setNotice("");
    try {
      const result = await sendRequest({
        mode: "publish",
        items: selected.map(({ selected: _selected, ...item }) => item),
      });
      const created = Array.isArray(result.created) ? result.created : [];
      setDrafts((current) => current.filter((item) => !item.selected));
      const articleCount = created.filter((item: any) => item.kind === "article").length;
      const missionCount = created.filter((item: any) => item.kind === "mission").length;
      setNotice(`${articleCount} artigo(s) e ${missionCount} missão(ões) publicados com sucesso.`);
      await onPublished?.();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Não foi possível publicar os conteúdos.");
    } finally {
      setPublishing(false);
    }
  };

  const discardDrafts = () => {
    setDrafts([]);
    setSummary("");
    setError("");
    setNotice("Os rascunhos foram descartados. Nenhuma alteração foi feita na aplicação.");
  };

  return (
    <section className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-secondary/5 p-5 md:p-7 space-y-5">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-primary">
            <WandSparkles className="w-6 h-6" />
            <h2 className="text-lg font-extrabold">Assistente de Conteúdo IA</h2>
          </div>
          <p className="text-sm text-text-muted max-w-2xl">
            Dá uma instrução em linguagem natural. A IA prepara artigos e missões, considera os conteúdos recentes para evitar repetições e apresenta tudo para revisão.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-primary shrink-0">
          <Sparkles className="w-3.5 h-3.5" /> Workers AI
        </span>
      </div>

      <form onSubmit={handleGenerate} className="space-y-3">
        <label htmlFor="admin-content-instruction" className="block text-xs font-bold uppercase tracking-widest text-text-muted">
          O que queres que a IA crie?
        </label>
        <textarea
          id="admin-content-instruction"
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          maxLength={3000}
          rows={3}
          placeholder="Ex.: Cria 5 missões de gratidão para iniciantes e 2 artigos sobre saúde emocional, sem repetir os temas existentes."
          className="w-full resize-y rounded-2xl border-2 border-slate-800 bg-slate-950/70 px-4 py-3 text-sm text-text outline-none transition-colors focus:border-primary"
        />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[11px] text-text-muted">Máximo de 5 conteúdos por pedido. A IA não publica nem apaga nada sozinha.</p>
          <button
            type="submit"
            disabled={loading || publishing || !instruction.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {loading ? "A preparar conteúdos..." : "Gerar com IA"}
          </button>
        </div>
      </form>

      {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-300">{notice}</div>}

      {drafts.length > 0 && (
        <div className="space-y-4 border-t border-slate-700/70 pt-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-text">Revisão dos rascunhos</h3>
              <p className="text-xs text-text-muted mt-1">{summary}</p>
            </div>
            <div className="text-xs font-bold text-text-muted">{selectedCount} de {drafts.length} selecionado(s)</div>
          </div>

          <div className="space-y-4">
            {drafts.map((draft, index) => (
              <article key={`${draft.kind}-${index}`} className="rounded-2xl border border-slate-700 bg-slate-950/40 p-4 md:p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-text-muted">
                    <input
                      type="checkbox"
                      checked={draft.selected}
                      onChange={(event) => updateDraft(index, { selected: event.target.checked })}
                      className="h-4 w-4 accent-primary"
                    />
                    {draft.kind === "article" ? "Artigo" : "Missão"}
                  </label>
                  <button
                    type="button"
                    onClick={() => setDrafts((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                    className="rounded-lg p-2 text-text-muted transition hover:bg-red-500/10 hover:text-red-400"
                    aria-label="Remover rascunho"
                    title="Remover rascunho"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid gap-3 md:grid-cols-[1fr_220px]">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Título</label>
                    <input
                      value={draft.title}
                      onChange={(event) => updateDraft(index, { title: event.target.value })}
                      maxLength={160}
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-text outline-none focus:border-primary"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Categoria</label>
                    <select
                      value={draft.category}
                      onChange={(event) => updateDraft(index, { category: event.target.value })}
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-text outline-none focus:border-primary"
                    >
                      {(draft.kind === "article" ? ARTICLE_CATEGORIES : MISSION_CATEGORIES).map((category) => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {draft.kind === "article" ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Resumo</label>
                      <textarea
                        value={draft.excerpt}
                        onChange={(event) => updateDraft(index, { excerpt: event.target.value })}
                        rows={2}
                        maxLength={500}
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-text outline-none focus:border-primary"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Artigo em Markdown</label>
                      <textarea
                        value={draft.content}
                        onChange={(event) => updateDraft(index, { content: event.target.value })}
                        rows={12}
                        maxLength={18000}
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm leading-relaxed text-text outline-none focus:border-primary"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-[1fr_130px]">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted">O que o utilizador deve fazer?</label>
                      <textarea
                        value={draft.description}
                        onChange={(event) => updateDraft(index, { description: event.target.value })}
                        rows={4}
                        maxLength={2500}
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm leading-relaxed text-text outline-none focus:border-primary"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Pontos</label>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        step={1}
                        value={draft.points}
                        onChange={(event) => updateDraft(index, { points: Number(event.target.value) })}
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-text outline-none focus:border-primary"
                      />
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={discardDrafts}
              disabled={publishing}
              className="text-xs font-bold text-text-muted underline-offset-4 hover:underline disabled:opacity-50"
            >
              Descartar rascunhos
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={publishing || selectedCount === 0}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-secondary px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {publishing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {publishing ? "A publicar..." : `Publicar ${selectedCount} conteúdo(s)`}
            </button>
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-text-muted">
            <span>{selectedArticleCount} artigo(s)</span>
            <span>{selectedMissionCount} missão(ões)</span>
            <span>Publicação confirmada manualmente</span>
          </div>
        </div>
      )}
    </section>
  );
}
