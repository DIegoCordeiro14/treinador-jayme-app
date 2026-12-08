import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Termos de uso · Coach EDN" };

// Versão inicial (2026-12-08) escrita a partir do que o app realmente faz. Revisar com o responsável
// pelo Coach EDN antes de divulgar como texto jurídico definitivo.
export default function TermosPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 text-zinc-200">
      <h1 className="text-2xl font-black text-zinc-100">Termos de uso</h1>
      <p className="mt-1 text-sm text-zinc-400">Versão de 8 de dezembro de 2026</p>

      <section className="mt-6 space-y-3 text-sm leading-relaxed">
        <h2 className="text-base font-bold text-zinc-100">1. O que é o Coach EDN</h2>
        <p>
          O Coach EDN é um aplicativo de acompanhamento de treino, atividade física, nutrição e evolução corporal,
          oferecido pelo treinador responsável aos seus alunos. Ele organiza planos de treino, registra sessões,
          atividades, refeições e medidas, e sugere ajustes com base nesses registros.
        </p>

        <h2 className="text-base font-bold text-zinc-100">2. O que o app não é</h2>
        <p>
          O app não substitui avaliação médica, nutricional ou fisioterapêutica. As sugestões de carga, descanso,
          calorias e recuperação são estimativas calculadas a partir do que você registra e devem ser confirmadas
          por você antes de serem aplicadas. Em caso de dor, lesão, doença ou gestação, procure um profissional de saúde.
        </p>

        <h2 className="text-base font-bold text-zinc-100">3. Sua conta</h2>
        <p>
          Você é responsável por manter sua senha em segurança e por registrar dados verdadeiros. Você pode excluir a
          conta a qualquer momento em Perfil, o que apaga seus dados conforme a{" "}
          <Link href="/privacidade" className="text-edn-primary underline">Política de privacidade</Link>.
        </p>

        <h2 className="text-base font-bold text-zinc-100">4. Uso aceitável</h2>
        <p>
          Não use o app para assediar outros alunos no feed, equipes ou desafios, nem para enviar conteúdo ilegal.
          O treinador pode remover conteúdo e suspender contas que descumpram estas regras.
        </p>

        <h2 className="text-base font-bold text-zinc-100">5. Disponibilidade e mudanças</h2>
        <p>
          O app pode ficar indisponível para manutenção e pode mudar de funcionalidades. Mudanças relevantes nestes
          termos serão avisadas dentro do app.
        </p>

        <h2 className="text-base font-bold text-zinc-100">6. Contato</h2>
        <p>Dúvidas sobre estes termos: fale com o treinador responsável pelo seu acompanhamento.</p>
      </section>

      <p className="mt-8 text-sm">
        <Link href="/" className="text-zinc-400 underline">Voltar ao início</Link>
      </p>
    </main>
  );
}
