import type { Metadata } from 'next';
import Link from 'next/link';
import { DeleteMyData } from '@/components/account/DeleteMyData';

export const metadata: Metadata = {
  title: 'Privacy and data requests | GameVerse',
  description: 'How GameVerse handles guest, game, photo and voice data, and how to request deletion.',
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 text-game-text sm:py-16">
      <Link href="/" className="inline-flex min-h-11 items-center text-sm font-semibold text-game-mint">
        Back to GameVerse
      </Link>
      <h1 className="mt-6 text-4xl font-semibold text-white">Privacy and data requests</h1>
      <p className="mt-4 leading-7 text-game-muted">
        This notice covers the GameVerse website and mobile app, operated by Sayonara Labs.
        For privacy questions, email <a className="text-game-mint underline" href="mailto:msayantan05@gmail.com">msayantan05@gmail.com</a>.
      </p>

      <section className="mt-10 space-y-4 leading-7" aria-labelledby="data-heading">
        <h2 id="data-heading" className="text-2xl font-semibold text-white">Information used to play</h2>
        <p>When you choose a guest name, GameVerse creates a guest identifier, assigns an avatar and issues a session token. The app stores the session on your device; the website stores it in browser storage.</p>
        <p>Rooms and games use player identifiers, room codes, game choices and results. Chat messages are relayed to the room in real time and are not stored on our servers; they may be kept in participants&apos; browser session storage. Messages are filtered for abusive language. If you report a player, we store the report reason, the reported message excerpt, the room code and both player identifiers so we can act on abuse. Please do not put sensitive information in a name or chat.</p>
        <p>If you use Photobooth, captured images are sent to the game server and shared with the other participant. Participants can save or share their own copies. Camera access is requested for this feature.</p>
        <p>If you join voice chat, microphone audio is sent to other participants using peer connections. Connection setup uses the GameVerse server and Google and Cloudflare STUN services; network addresses can be visible to those services and other participants.</p>
        <p>Hosting and network providers process connection information such as IP addresses and operational logs to deliver and protect the service. GameVerse uses Vercel for the website and Render for its backend; database and infrastructure providers also process data on our behalf.</p>
      </section>

      <section className="mt-10 space-y-4 leading-7" aria-labelledby="retention-heading">
        <h2 id="retention-heading" className="text-2xl font-semibold text-white">Storage and retention</h2>
        <p>The server removes guest profiles after more than one hour since their last recorded activity. Chat reports are kept until the reported or reporting profile is deleted. Finished game records keep only unlinked random identifiers. Provider logs and backups can remain for different periods.</p>
        <p>Signing out removes the guest session from the app or browser but does not by itself delete all server data. Clearing the app&apos;s storage or your browser&apos;s site data removes data on that device, but not copies already shared with other players or held by service providers.</p>
      </section>

      <section id="deletion" className="mt-10 space-y-4 leading-7" aria-labelledby="deletion-heading">
        <h2 id="deletion-heading" className="text-2xl font-semibold text-white">Delete your data</h2>
        <p>You can delete your GameVerse data yourself, instantly, from this page or in the app (tap your avatar on the home screen, then Delete my data). If you are in a game that is still in progress, finish or leave it first.</p>
        <DeleteMyData />
        <p>Deletion removes your guest profile, your membership of rooms, and chat reports you filed or that were filed about you, and ends your session. Finished game records are kept only with random identifiers that are no longer linked to any profile. Chat messages are not stored on our servers. Hosting provider logs and backups expire on those providers&apos; schedules.</p>
        <p>You can also request deletion of, or access to, your data by emailing <a className="text-game-mint underline" href="mailto:msayantan05@gmail.com?subject=GameVerse%20privacy%20request">msayantan05@gmail.com</a>. Include your guest name and an approximate date of use. Do not email session tokens, passwords or verification codes.</p>
      </section>

      <section className="mt-10 space-y-4 leading-7" aria-labelledby="choices-heading">
        <h2 id="choices-heading" className="text-2xl font-semibold text-white">Your choices</h2>
        <p>You can play without using voice chat or Photobooth. You can deny or revoke microphone and camera permissions in your device or browser settings. You can report or block other players from the chat. See our <Link className="text-game-mint underline" href="/terms">Terms and community guidelines</Link>. Contact us if you have questions about your data or this notice.</p>
      </section>
    </main>
  );
}
