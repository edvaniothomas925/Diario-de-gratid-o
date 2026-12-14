import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Plus, Minus } from 'lucide-react';
import { Post, STATIC_POSTS, EDITORIAL_IMAGES, apiFetch, resolvePostImage } from '../types';
import { Button, Card, EditorialImage } from './ui';
import { cn } from '../lib/utils';

const FAQ_ITEMS = [
  {
    q: 'Como um diário de gratidão ajuda na rotina?',
    a: 'Ao registrar experiências positivas concretas todos os dias, você treina sua atenção para notar o que funciona bem, reduzindo a sobrecarga mental e fortalecendo a clareza emocional.',
  },
  {
    q: 'Quanto tempo preciso dedicar por dia?',
    a: 'De 3 a 5 minutos são suficientes. Escrever duas ou três frases sinceras no mesmo horário costuma trazer mais resultado do que textos longos feitos de vez em quando.',
  },
  {
    q: 'O aplicativo é gratuito?',
    a: 'Sim. Você pode escrever no diário, consultar seu histórico completo e realizar os exercícios práticos gratuitamente.',
  },
  {
    q: 'Meus registros ficam privados?',
    a: 'Sim. Suas anotações são pessoais e associadas exclusivamente à sua conta, sem exposição pública ou feeds sociais.',
  },
];

export const LandingPage = ({ isAuthenticated }: { isAuthenticated?: boolean }) => {
  const [posts, setPosts] = useState<Post[]>(STATIC_POSTS);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    let active = true;
    apiFetch<{ posts: Post[] }>('/api/posts?limit=4')
      .then((data) => {
        if (active && data.posts?.length) {
          setPosts([...STATIC_POSTS, ...data.posts].slice(0, 3));
        }
      })
      .catch(() => {
        // Fallback to STATIC_POSTS silently on public landing
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-20 sm:space-y-24 pb-20 sm:pb-24">
      {/* 1. Split Hero */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 md:pt-16 space-y-12 sm:space-y-14">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wide text-primary">
              Prática diária de atenção plena
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[3.25rem] font-semibold tracking-tight leading-[1.1] text-text">
              Um espaço calmo para registrar o que importa.
            </h1>
            <p className="text-base text-text-muted leading-relaxed max-w-xl">
              Anote três momentos de gratidão por dia, acompanhe sua constância sem pressão e construa um hábito leve para a mente.
            </p>
            <div className="flex flex-wrap items-center gap-5 pt-2">
              <Link to="/app">
                <Button className="px-6 py-3">
                  {isAuthenticated ? 'Abrir meu diário' : 'Começar meu diário'}
                </Button>
              </Link>
              <Link
                to="/exercises"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-text hover:text-primary transition-colors py-2 whitespace-nowrap shrink-0"
              >
                <span>Explorar práticas</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[260px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-border-theme bg-surface">
              <EditorialImage
                src={EDITORIAL_IMAGES.hero}
                alt="Caderno aberto sobre mesa de madeira iluminada pela luz da manhã"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Clean 3-column editorial pillars row */}
        <div className="grid md:grid-cols-3 gap-8 border-t border-b border-border-theme py-10">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-text">01. Escrita sem ruído</h2>
            <p className="text-sm text-text-muted leading-relaxed">
              Editor direto, com formatação essencial e rascunho preservado automaticamente no seu navegador.
            </p>
          </div>
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-text">02. Práticas de cinco minutos</h2>
            <p className="text-sm text-text-muted leading-relaxed">
              Missões diárias e roteiros guiados para aqueles dias em que você não sabe por onde começar.
            </p>
          </div>
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-text">03. Privado e disponível offline</h2>
            <p className="text-sm text-text-muted leading-relaxed">
              Seus registros permanecem particulares e o aplicativo funciona mesmo sem internet estável.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Science & Evidence */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-3 max-w-xl">
              <p className="text-xs font-medium text-primary">Base científica</p>
              <h2 className="font-serif text-3xl font-semibold tracking-tight text-text">
                Por que cinco minutos por dia funcionam
              </h2>
              <p className="text-sm text-text-muted leading-relaxed">
                A escrita reflexiva ajuda a interromper o piloto automático e treina o cérebro para reconhecer estabilidade em meio à rotina.
              </p>
            </div>

            <div className="divide-y divide-border-theme border-t border-b border-border-theme">
              <div className="py-5 grid sm:grid-cols-12 gap-2 sm:gap-6">
                <h3 className="sm:col-span-4 text-sm font-semibold text-text">Regulação emocional</h3>
                <p className="sm:col-span-8 text-sm text-text-muted leading-relaxed">
                  Pesquisas de neuroimagem associam a prática frequente de gratidão à ativação do córtex pré-frontal medial, favorecendo equilíbrio emocional.
                </p>
              </div>
              <div className="py-5 grid sm:grid-cols-12 gap-2 sm:gap-6">
                <h3 className="sm:col-span-4 text-sm font-semibold text-text">Menor carga de estresse</h3>
                <p className="sm:col-span-8 text-sm text-text-muted leading-relaxed">
                  Estudos conduzidos na UC Davis observaram redução gradual nos níveis de cortisol em participantes que mantiveram registros semanais.
                </p>
              </div>
              <div className="py-5 grid sm:grid-cols-12 gap-2 sm:gap-6">
                <h3 className="sm:col-span-4 text-sm font-semibold text-text">Sono mais tranquilo</h3>
                <p className="sm:col-span-8 text-sm text-text-muted leading-relaxed">
                  Anotar pontos positivos antes de dormir desacelera a ruminação mental e contribui para um descanso mais contínuo.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <Card className="p-6 sm:p-8 space-y-6 bg-surface/50">
              <blockquote className="font-serif text-xl sm:text-2xl leading-snug text-text italic">
                “Não é o que temos, mas o que desfrutamos com atenção que constitui a nossa abundância.”
              </blockquote>
              <div className="text-xs text-text-muted">Epicuro · Filosofia clássica</div>
              <div className="pt-2 border-t border-border-theme">
                <Link
                  to="/articles"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  <span>Ler guias e pesquisas completas</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* 3. Featured Reading */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border-theme pb-5">
          <div className="space-y-1">
            <p className="text-xs font-medium text-primary">Leitura</p>
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-text">
              Artigos e guias práticos
            </h2>
          </div>
          <Link
            to="/articles"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted hover:text-text transition-colors whitespace-nowrap shrink-0"
          >
            <span>Ver todos os artigos</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid md:grid-cols-3 gap-8">
          {posts.slice(0, 3).map((post) => (
            <Link key={post.id} to="/articles" className="group flex flex-col space-y-4">
              <div className="aspect-[4/3] rounded-xl overflow-hidden border border-border-theme bg-surface">
                <EditorialImage
                  src={resolvePostImage(post)}
                  alt={post.title}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
              </div>
              <div className="space-y-2">
                <div className="text-xs text-text-muted flex items-center gap-2">
                  <span>{post.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{post.date}</span>
                </div>
                <h3 className="font-serif text-xl font-semibold text-text group-hover:text-primary transition-colors leading-snug">
                  {post.title}
                </h3>
                <p className="text-sm text-text-muted line-clamp-2 leading-relaxed">{post.excerpt}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. FAQ & Closing Invitation */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 space-y-14 sm:space-y-16">
        <div className="space-y-6">
          <h2 className="font-serif text-3xl font-semibold tracking-tight text-text">
            Perguntas frequentes
          </h2>
          <div className="divide-y divide-border-theme border-t border-b border-border-theme">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                    aria-expanded={isOpen}
                  >
                    <span className="text-base font-medium text-text group-hover:text-primary transition-colors">
                      {item.q}
                    </span>
                    <span className="text-text-muted shrink-0">
                      {isOpen ? <Minus className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    </span>
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-sm text-text-muted leading-relaxed max-w-2xl">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="border border-border-theme rounded-2xl bg-card p-6 sm:p-8 md:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-lg">
            <h2 className="font-serif text-2xl md:text-3xl font-semibold text-text">
              Pronto para começar sua prática?
            </h2>
            <p className="text-sm text-text-muted">
              Crie sua conta gratuitamente ou entre com o Google em segundos.
            </p>
          </div>
          <Link to="/app" className="shrink-0">
            <Button className="w-full sm:w-auto px-7 py-3">
              {isAuthenticated ? 'Ir para o diário' : 'Começar agora'}
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
};
