import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Terms and community guidelines | GameVerse',
  description: 'The rules for playing, chatting and talking with others on GameVerse.',
};

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 text-game-text sm:py-16">
      <Link href="/" className="inline-flex min-h-11 items-center text-sm font-semibold text-game-mint">
        Back to GameVerse
      </Link>
      <h1 className="mt-6 text-4xl font-semibold text-white">Terms and community guidelines</h1>
      <p className="mt-4 leading-7 text-game-muted">
        GameVerse is a free multiplayer games service operated by Sayonara Labs. By using the website or app you agree to
        these terms. You must be at least 13 years old to use GameVerse.
      </p>

      <section className="mt-10 space-y-4 leading-7" aria-labelledby="conduct-heading">
        <h2 id="conduct-heading" className="text-2xl font-semibold text-white">Community guidelines</h2>
        <p>Player names, chat messages, voice chat and Photobooth images must not contain:</p>
        <ul className="list-disc space-y-1 pl-6">
          <li>harassment, bullying, threats or encouragement of self-harm;</li>
          <li>hate speech or attacks based on identity;</li>
          <li>sexual content or any content that sexualises minors;</li>
          <li>spam, scams, advertising or links to harmful content;</li>
          <li>another person&apos;s private information;</li>
          <li>cheating, exploiting bugs or disrupting other players&apos; games.</li>
        </ul>
        <p>There is zero tolerance for objectionable content or abusive users.</p>
      </section>

      <section className="mt-10 space-y-4 leading-7" aria-labelledby="safety-heading">
        <h2 id="safety-heading" className="text-2xl font-semibold text-white">Reporting, blocking and enforcement</h2>
        <p>Abusive words in chat are filtered automatically. Use Report next to any chat message to tell us about a player, and Block to hide that player&apos;s messages and mute their voice on your device. You only join voice chat if you choose to, and you can leave at any time.</p>
        <p>Players reported by several people are muted automatically. We review reports and may remove names or messages, mute, or block players who break these guidelines, without notice. For urgent concerns email <a className="text-game-mint underline" href="mailto:msayantan05@gmail.com?subject=GameVerse%20safety%20report">msayantan05@gmail.com</a>; we aim to act within 24 hours.</p>
      </section>

      <section className="mt-10 space-y-4 leading-7" aria-labelledby="service-heading">
        <h2 id="service-heading" className="text-2xl font-semibold text-white">The service</h2>
        <p>GameVerse is provided as-is and may change, be interrupted or be discontinued. Guest profiles are temporary. To the extent permitted by law, we are not liable for indirect losses arising from use of the service.</p>
        <p>How we handle data is described in our <Link className="text-game-mint underline" href="/privacy">Privacy notice</Link>, where you can also delete your data.</p>
      </section>
    </main>
  );
}
