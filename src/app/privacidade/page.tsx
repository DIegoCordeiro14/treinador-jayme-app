import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Política de privacidade · Coach EDN" };

// Versão inicial (2026-12-08) escrita a partir do que o app realmente coleta e para onde envia.
// Revisar com o responsável pelo Coach EDN antes de divulgar como texto jurídico definitivo.
export default function PrivacidadePage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 text-zinc-200">
      <h1 className="text-2xl font-black text-zinc-100">Política de privacidade</h1>
      <p className="mt-1 text-sm text-zinc-400">Versão de 8 de dezembro de 2026 · Lei Geral de Proteção de Dados (LGPD)</p>

      <section className="mt-6 space-y-3 text-sm leading-relaxed">
        <h2 className="text-base font-bold text-zinc-100">1. Quais dados o app guarda</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Conta: nome, e-mail, foto (opcional).</li>
          <li>Perfil físico: sexo, idade, altura, peso, objetivo, nível, frequência de treino, limitações informadas.</li>
          <li>Treino e atividade: planos, séries registradas, atividades (duração, distância, frequência cardíaca, trajeto GPS quando você usa o rastreador).</li>
          <li>Nutrição: refeições registradas, fotos de refeições (quando você envia), metas de calorias e proteína.</li>
          <li>Corpo: pesagens, medidas, bioimpedância, registros de sono e recuperação que você informa.</li>
          <li>Saúde: documentos e exames que você mesmo enviar, guardados de forma privada na sua conta.</li>
          <li>Comunidade: publicações no feed, equipes, desafios, pontuação e conquistas.</li>
          <li>Conversas com o Coach EDN (assistente de IA) e as propostas que ele gerou.</li>
        </ul>

        <h2 className="text-base font-bold text-zinc-100">2. Para que os dados são usados</h2>
        <p>
          Para montar e ajustar seu treino, calcular estimativas de gasto e metas, mostrar sua evolução, permitir
          a interação com outros alunos que você escolher (equipes, feed, ranking) e para o treinador acompanhar
          seu progresso. Nenhuma sugestão é aplicada sem a sua confirmação.
        </p>

        <h2 className="text-base font-bold text-zinc-100">3. Com quem os dados são compartilhados</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Supabase</strong>: hospeda o banco de dados e os arquivos, com acesso restrito à sua própria conta por regras de segurança por usuário.</li>
          <li><strong>Serviço de IA (Anthropic)</strong>: recebe o texto das suas perguntas ao Coach e, só quando você envia, fotos de refeições e o texto de documentos de saúde para extração. Você é avisado e consente antes do primeiro envio de documento.</li>
          <li><strong>Strava e Health Connect</strong>: só se você conectar; o app lê suas atividades e sinais do relógio. Você pode desconectar em Dispositivos e sincronização.</li>
          <li><strong>Outros alunos</strong>: só o que você publica no feed, nas equipes e nos desafios. Peso, medidas, refeições e documentos nunca são compartilhados com outros alunos.</li>
          <li><strong>Treinador responsável</strong>: vê seus dados de treino, atividade, nutrição e evolução para o acompanhamento.</li>
        </ul>
        <p>O app não vende dados nem usa anúncios.</p>

        <h2 className="text-base font-bold text-zinc-100">4. Dados no seu aparelho</h2>
        <p>
          Registros feitos sem internet ficam guardados no aparelho até serem enviados. Preferências de tela e
          listas de recentes ficam só no aparelho. Ao sair da conta, o app limpa o cache local.
        </p>

        <h2 className="text-base font-bold text-zinc-100">5. Seus direitos</h2>
        <p>
          Você pode ver, corrigir e exportar seus dados nas telas do app, confirmar ou corrigir medidas na Central
          de Dados, e <strong>excluir a conta</strong> em Perfil. A exclusão apaga sua conta de acesso, seus registros
          e seus arquivos; dados já agregados em rankings de equipes deixam de ser ligados a você.
        </p>

        <h2 className="text-base font-bold text-zinc-100">6. Retenção e segurança</h2>
        <p>
          Os dados ficam guardados enquanto a conta existir. Itens excluídos por você vão para uma lixeira por até
          30 dias e depois são apagados. O acesso ao banco é protegido por autenticação e por regras que impedem
          um usuário de ler dados de outro.
        </p>

        <h2 className="text-base font-bold text-zinc-100">7. Contato</h2>
        <p>Para exercer seus direitos ou tirar dúvidas, fale com o treinador responsável pelo seu acompanhamento.</p>
      </section>

      <p className="mt-8 flex gap-4 text-sm">
        <Link href="/termos" className="text-zinc-400 underline">Termos de uso</Link>
        <Link href="/" className="text-zinc-400 underline">Voltar ao início</Link>
      </p>
    </main>
  );
}
