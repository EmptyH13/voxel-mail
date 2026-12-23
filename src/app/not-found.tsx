import { requestLocale } from "@/lib/request-locale";
import { dictionaries } from "@/lib/i18n";

export default async function NotFound() {
  const t = dictionaries[await requestLocale()];
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-4xl">{t.nothingHere}</h1>
        <p className="mt-2 text-muted">{t.pageMissing}</p>
      </div>
    </main>
  );
}
