// The legal notice and privacy policy of a public copy. Who runs it comes from the OPERATOR
// setting, never from this repository. Keep the texts true: change them with the app.
const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function readOperator(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const email = lines.find((l) => /^\S+@\S+\.\S+$/.test(l));
  const phone = lines.find((l) => /^\+?[\d\s()/-]{6,}$/.test(l) && l !== email);
  const [name, ...address] = lines.filter((l) => l !== email && l !== phone);
  if (!name || address.length < 2 || !email) throw new Error("OPERATOR needs a name, a street, a town and an email address, each on its own line.");
  return { name, address, email, phone };
}

const contact = (o, phone) =>
  `<p>${[o.name, ...o.address].map(esc).join("<br>")}</p><p>E-Mail: <a href="mailto:${esc(o.email)}">${esc(o.email)}</a>${o.phone ? `<br>${phone}: ${esc(o.phone)}` : ""}</p>`;

const page = (title, body, fonts) => `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<title>${title} – Trailbook</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>
@font-face { font-family: "Yeseva One"; src: url("${fonts.title}") format("woff2"); font-display: swap; }
@font-face { font-family: "Nunito Sans"; src: url("${fonts.text}") format("woff2"); font-weight: 200 1000; font-display: swap; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff1d6; color: #2f0d36; font: 400 1.0625rem/1.6 "Nunito Sans", system-ui, sans-serif; }
header { background: #2f0d36; color: #fff; padding: 14px 20px; }
header a { font: 400 1.5rem/1 "Yeseva One", Georgia, serif; text-decoration: none; }
main { max-width: 44rem; padding: 32px 20px 56px; }
h1, h2, h3 { font-family: "Yeseva One", Georgia, serif; font-weight: 400; line-height: 1.15; overflow-wrap: break-word; }
h1 { font-size: clamp(1.75rem, 8vw, 2.25rem); margin: 0 0 20px; hyphens: auto; }
h2 { font-size: 1.75rem; margin: 56px 0 12px; }
h3 { font-size: 1.25rem; margin: 28px 0 6px; }
p, ul { margin: 0 0 12px; }
a { color: inherit; text-underline-offset: 3px; }
:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
@media (min-width: 900px) { header, main { padding-inline: 48px; } main { max-width: 50rem; } }
</style>
</head>
<body>
<header><a href="/">Trailbook</a></header>
<main>
${body}
</main>
</body>
</html>
`;

export const FOOTER = `<footer class="legal"><a href="/impressum.html" lang="de">Impressum</a> <a href="/datenschutz.html" lang="de">Datenschutz</a> <a href="/datenschutz.html#en" lang="en">Privacy</a> <a href="/datenschutz.html#hu" lang="hu">Adatvédelem</a></footer>\n`;

export const imprintPage = (o, fonts) => page("Impressum", `<h1>Impressum</h1>
<p>Angaben gemäß § 18 Abs. 1 Medienstaatsvertrag (MStV)</p>
${contact(o, "Telefon")}
<p>Trailbook ist ein privates, nicht kommerzielles Projekt. Die Nutzung ist kostenlos, und es gibt keine Werbung.</p>
<h2 lang="en">Legal notice</h2>
<p lang="en">Trailbook is a private, non-commercial project run by the person named above. It is free to use and carries no advertising.</p>
<h2 lang="hu">Impresszum</h2>
<p lang="hu">A Trailbook magánjellegű, nem kereskedelmi projekt, amelyet a fent megnevezett személy üzemeltet. A használata ingyenes, és nincs benne reklám.</p>`, fonts);

const links = {
  hoster: `<a href="https://all-inkl.com/datenschutz/">all-inkl.com</a>`,
  tiles: `<a href="https://openfreemap.org/privacy/">openfreemap.org/privacy</a>`,
};

const texts = {
  de: {
    title: "Datenschutzerklärung",
    phone: "Telefon",
    body: (who) => `
<h3>Das Wichtigste</h3>
<p>Deine Fotos und Videos werden nicht hochgeladen. Trailbook liest und verkleinert sie in deinem Browser und speichert deine Alben nur auf deinem Gerät. Es gibt keine Konten, keine Werbung, kein Tracking und keine Cookies.</p>
<h3>Wer verantwortlich ist</h3>${who}
<h3>Aufruf der Website</h3>
<p>Beim Aufruf überträgt dein Browser deine IP-Adresse, den Zeitpunkt, die abgerufene Adresse, die zuvor besuchte Seite sowie Angaben zu Browser und Betriebssystem. Das ist nötig, um die Seite auszuliefern. Der Webserver schreibt diese Angaben in Zugriffsprotokolle, die IP-Adresse dabei nur gekürzt. Sie dienen dazu, Fehler und Angriffe zu erkennen, und werden nach höchstens sieben Tagen gelöscht. Aus ihnen entsteht außerdem eine zusammengefasste Statistik, zum Beispiel über die Zahl der Besuche und die abgerufenen Seiten. Sie kann gekürzte IP-Adressen enthalten, aber keine vollständigen, ist passwortgeschützt und bleibt auch nach dem Löschen der Protokolle erhalten. Davon unabhängig kann der Hosting-Anbieter die vollständige IP-Adresse zur Abwehr von Angriffen in eigenen Protokollen bis zu sieben Tage speichern.</p>
<p>Die Website liegt bei ALL-INKL.COM – Neue Medien Münnich, Hauptstraße 68, 02742 Friedersdorf, Deutschland (${links.hoster}). Der Anbieter verarbeitet die Daten in meinem Auftrag nach Art. 28 DSGVO.</p>
<h3>Ortsnamen, Ortssuche und Sehenswertes</h3>
<p>Für jede Station deines Albums schickt dein Browser deren ungefähre Position und die Albumsprache an diesen Server. Suchst du nach einem Ort, schickt er deinen Suchtext. Der Server fragt damit Nominatim (OpenStreetMap Foundation, Vereinigtes Königreich) und Wikipedia (Wikimedia Foundation, USA). Diese Dienste sehen die Position oder den Suchtext, aber nicht deine IP-Adresse, denn die Anfrage kommt vom Server.</p>
<p>Die Antworten bleiben bis zu 30 Tage auf dem Server zwischengespeichert, ohne Bezug zu dir. Trailbook überträgt Positionen und Suchtexte so, dass sie nicht in Zugriffsprotokollen stehen.</p>
<p>Damit niemand den Dienst überlastet oder die Zählung von Alben und Exporten verfälscht, zählt der Server die Anfragen je Besucher. Dafür speichert er einen Prüfwert deiner IP-Adresse, der mit einem Zufallswert gebildet wird, nicht die Adresse selbst. Gezählt wird jeweils für zehn Minuten. Mit der ersten neuen Anfrage dieser Art danach werden Zählung und Zufallswert gelöscht und neu begonnen.</p>
<h3>Zählung von Alben und Exporten</h3>
<p>Ich möchte wissen, wie viele Alben angelegt und wie viele exportiert werden. Bekommt ein neues Album seine ersten Fotos oder ist ein Export fertig, meldet dein Browser das diesem Server: dass ein Album angelegt wurde, oder das Dateiformat und ob das Album in diesem Besuch neu angelegt, schon vorher vorhanden oder bereits exportiert war. Dazu kommt, ob ein KI-Agent die dafür vorgesehenen Funktionen der Seite benutzt hat. Nichts aus deinem Album wird dabei übertragen, auch keine Kennung.</p>
<p>Erstellst du oder ein KI-Agent ein Album mit dem Skript aus dem Quellcode auf einem eigenen Computer, meldet auch das Skript diesem Server, dass es ein Album geschrieben hat und in welchen Dateiformaten. Mit der Option --no-count lässt sich das abschalten.</p>
<p>Der Server zählt damit nur Summen je Monat hoch. Sie enthalten weder IP-Adressen noch andere Angaben zu dir und bleiben dauerhaft gespeichert. Auf deinem Gerät wird für die Zählung nichts gespeichert. Das Demo-Album wird nicht gezählt.</p>
<h3>Karte</h3>
<p>Öffnest du ein Album, lädt dein Browser die Karte direkt von OpenFreeMap (Hyperknot Software Kft., Petőfi Sándor utca 48., 2724 Újlengyel, Ungarn). Sind die Ortsnamen gerade überlastet, bestimmt er auch diese aus den Kartendaten. OpenFreeMap erhält dabei deine IP-Adresse, Angaben zum Browser, die Adresse dieser Website und den angezeigten Kartenausschnitt. OpenFreeMap liefert die Karte über Cloudflare aus. Dabei können Daten in Länder außerhalb der EU gelangen, auch in die USA. Grundlage dafür sind die Standardvertragsklauseln der EU. Mehr dazu: ${links.tiles}.</p>
<h3>Speicher in deinem Browser</h3>
<p>Trailbook speichert deine Alben mit Fotos und Positionen (IndexedDB) und deine Sprachwahl (Local Storage) in deinem Browser. Ich habe darauf keinen Zugriff. Diese Speicherung ist für die von dir gewünschte Funktion unbedingt erforderlich und braucht deshalb keine Einwilligung (§ 25 Abs. 2 Nr. 2 TDDDG). Du löschst die Daten, indem du das Album löschst oder die Websitedaten im Browser entfernst.</p>
<h3>Exportierte Alben</h3>
<p>Eine exportierte Datei enthält deine Fotos und die Positionen deiner Stationen, eine Trailbook-Datei auch den genauen Ort und die Aufnahmezeit jedes Fotos. GPX- und KML-Dateien enthalten nur die Stationen mit deinen Notizen. Jede Datei entsteht auf deinem Gerät, und du entscheidest, wem du sie gibst. Wer ein exportiertes HTML-Album mit Internetverbindung öffnet, lädt die Karte ebenfalls von OpenFreeMap.</p>
<h3>Kontakt per E-Mail</h3>
<p>Schreibst du mir, verwende ich deine Angaben nur, um dir zu antworten, und lösche sie, wenn die Sache erledigt ist und keine gesetzliche Pflicht zur Aufbewahrung besteht.</p>
<h3>Rechtsgrundlage</h3>
<p>Grundlage der Verarbeitung ist mein berechtigtes Interesse nach Art. 6 Abs. 1 Buchst. f DSGVO: eine sichere, funktionierende Website mit den Ortsnamen, Hinweisen und Karten bereitzustellen, die du mit dem Anlegen eines Albums nutzen möchtest, ihre Nutzung in Zahlen zu überblicken und Nachrichten zu beantworten. Du musst keine Daten angeben. Ohne die Übertragung funktionieren aber Website, Karte und Ortsnamen nicht. Eine automatisierte Entscheidungsfindung oder ein Profiling findet nicht statt.</p>
<h3>Deine Rechte</h3>
<p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit (Art. 15 bis 20 DSGVO). Eine Nachricht an die Adresse oben genügt. Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel an deinem Wohnort oder an meinem.</p>
<p><strong>Widerspruchsrecht: Du kannst der Verarbeitung, die auf meinem berechtigten Interesse beruht, jederzeit aus Gründen widersprechen, die sich aus deiner besonderen Situation ergeben (Art. 21 DSGVO).</strong></p>`,
  },
  en: {
    title: "Privacy policy",
    phone: "Phone",
    body: (who) => `
<h3>In short</h3>
<p>Your photos and videos are not uploaded. Trailbook reads and shrinks them in your browser and keeps your albums only on your device. There are no accounts, no advertising, no tracking and no cookies.</p>
<h3>Who is responsible</h3>${who}
<h3>Visiting the website</h3>
<p>When you open the site, your browser sends your IP address, the time, the address requested, the page you came from, and details of your browser and operating system. This is needed to deliver the page. The web server writes these details to access logs, with the IP address shortened. The logs help to notice faults and attacks and are deleted after seven days at most. They are also summed up in statistics, such as the number of visits and the pages requested. These can contain shortened IP addresses but no full ones, are protected by a password and remain after the logs are deleted. Separately, to fend off attacks, the hosting provider may keep the full IP address in its own logs for up to seven days.</p>
<p>The site is hosted by ALL-INKL.COM – Neue Medien Münnich, Hauptstraße 68, 02742 Friedersdorf, Germany (${links.hoster}), which processes the data on my behalf under Art. 28 GDPR.</p>
<h3>Place names, place search and highlights</h3>
<p>For each stop in your album, your browser sends its approximate position and the album language to this server. If you search for a place, it sends your search text. The server uses them to ask Nominatim (OpenStreetMap Foundation, United Kingdom) and Wikipedia (Wikimedia Foundation, USA). These services see the position or the search text but not your IP address, because the request comes from the server.</p>
<p>The answers are kept on the server for up to 30 days, with no link to you. Trailbook sends positions and search texts in a way that keeps them out of access logs.</p>
<p>To keep anyone from overloading the service or distorting the counts of albums and exports, the server counts requests per visitor. For this it keeps a checksum of your IP address, made with a random value, not the address itself. Each count covers ten minutes. With the first new request of this kind after that, the counts and the random value are deleted and started afresh.</p>
<h3>Counting albums and exports</h3>
<p>I would like to know how many albums are created and how many are exported. When a new album gets its first photos or an export is finished, your browser tells this server: that an album was created, or the file format and whether the album was made in this visit, was there before, or had already been exported. It also tells whether an AI agent used the functions the page offers for that. Nothing from your album is sent, and no identifier.</p>
<p>If you or an AI agent make an album with the script from the source code on your own computer, the script also tells this server that it wrote an album and in which file formats. The option --no-count switches that off.</p>
<p>The server only adds this to totals for each month. They contain no IP addresses or other details about you and are kept permanently. Nothing is stored on your device for the counting. The demo album isn't counted.</p>
<h3>Map</h3>
<p>When you open an album, your browser loads the map directly from OpenFreeMap (Hyperknot Software Kft., Petőfi Sándor utca 48., 2724 Újlengyel, Hungary). If the place names are overloaded, it works them out from the map data as well. OpenFreeMap receives your IP address, details of your browser, the address of this website and the part of the map shown. It delivers the map through Cloudflare, so data can reach countries outside the EU, including the USA. The basis for this is the EU's standard contractual clauses. More at ${links.tiles}.</p>
<h3>Storage in your browser</h3>
<p>Trailbook keeps your albums with their photos and positions (IndexedDB) and your choice of language (local storage) in your browser. I have no access to them. This storage is strictly necessary for the function you asked for, so it needs no consent (Section 25(2) no. 2 of the German TDDDG). You remove the data by deleting the album or clearing the site's data in your browser.</p>
<h3>Exported albums</h3>
<p>An exported file contains your photos and the positions of your stops, and a Trailbook file also the exact place and time of every photo. GPX and KML files contain only the stops with your notes. Every file is made on your device, and you decide who gets it. Anyone who opens an exported HTML album while online also loads the map from OpenFreeMap.</p>
<h3>Contact by email</h3>
<p>If you write to me, I use your details only to reply, and delete them once the matter is settled and no law requires me to keep them.</p>
<h3>Legal basis</h3>
<p>The legal basis is my legitimate interest under Art. 6(1)(f) GDPR: providing a secure, working website with the place names, highlights and maps you want to use when you create an album, seeing in numbers how much the site is used, and answering messages. You don't have to provide any data, but the site, the map and the place names don't work without these transfers. There is no automated decision-making or profiling.</p>
<h3>Your rights</h3>
<p>You have the right to access, rectification, erasure, restriction of processing and data portability (Art. 15 to 20 GDPR). A message to the address above is enough. You can also complain to a data protection authority, for example where you live or where I live.</p>
<p><strong>Right to object: you can object at any time, on grounds relating to your particular situation, to processing based on my legitimate interest (Art. 21 GDPR).</strong></p>`,
  },
  hu: {
    title: "Adatvédelmi tájékoztató",
    phone: "Telefon",
    body: (who) => `
<h3>Röviden</h3>
<p>A fotóidat és videóidat nem töltjük fel. A Trailbook a böngésződben olvassa be és kicsinyíti le őket, az albumaidat pedig csak a saját eszközödön tárolja. Nincs felhasználói fiók, reklám, nyomkövetés és süti.</p>
<h3>Az adatkezelő</h3>${who}
<h3>Az oldal megnyitása</h3>
<p>Az oldal megnyitásakor a böngésződ elküldi az IP-címedet, az időpontot, a kért címet, az előzőleg meglátogatott oldalt, valamint a böngésző és az operációs rendszer adatait. Ez az oldal kiszolgálásához szükséges. A webszerver ezeket hozzáférési naplókba írja, az IP-címet csak rövidítve. A naplók a hibák és támadások felismerését szolgálják, és legfeljebb hét nap után törlődnek. Összesített statisztika is készül belőlük, például a látogatások számáról és a lekért oldalakról. Ebben rövidített IP-címek szerepelhetnek, teljesek nem. A statisztika jelszóval védett, és a naplók törlése után is megmarad. Ettől függetlenül a tárhelyszolgáltató a támadások elhárítására a teljes IP-címet a saját naplóiban legfeljebb hét napig tárolhatja.</p>
<p>A tárhelyszolgáltató az ALL-INKL.COM – Neue Medien Münnich, Hauptstraße 68, 02742 Friedersdorf, Németország (${links.hoster}), amely a GDPR 28. cikke alapján, a megbízásomból kezeli az adatokat.</p>
<h3>Helynevek, helykeresés és látnivalók</h3>
<p>A böngésződ az album minden megállójának hozzávetőleges helyét és az album nyelvét elküldi ennek a szervernek. Ha helyet keresel, a keresett szöveget küldi el. A szerver ezekkel kérdezi le a Nominatimot (OpenStreetMap Foundation, Egyesült Királyság) és a Wikipédiát (Wikimedia Foundation, USA). Ezek a szolgáltatások a helyet vagy a keresett szöveget látják, az IP-címedet nem, mert a kérés a szervertől érkezik.</p>
<p>A válaszokat a szerver legfeljebb 30 napig tárolja, hozzád nem köthető módon. A Trailbook úgy küldi el a helyeket és a keresett szövegeket, hogy azok ne kerüljenek a hozzáférési naplókba.</p>
<p>A túlterhelés, valamint az albumok és exportálások számlálásának meghamisítása ellen a szerver látogatónként számolja a kéréseket. Ehhez az IP-címed véletlen értékkel képzett ellenőrző összegét tárolja, magát a címet nem. Egy számlálás tíz percre szól. Az ezt követő első új ilyen kéréskor a számlálás és a véletlen érték törlődik, és újrakezdődik.</p>
<h3>Albumok és exportálások számlálása</h3>
<p>Szeretném tudni, hány album készül, és hányat exportálnak. Amikor egy új albumba bekerülnek az első fotók, vagy elkészül egy exportálás, a böngésződ jelzi ezt ennek a szervernek: azt, hogy új album készült, illetve a fájlformátumot, és hogy az album ebben a látogatásban készült, korábbról származik, vagy már exportáltad. Azt is jelzi, hogy MI-ügynök használta-e az oldal erre szolgáló funkcióit. Az albumodból semmit nem küld el, és azonosítót sem.</p>
<p>Ha te vagy egy MI-ügynök a forráskódban található szkripttel készít albumot egy saját számítógépen, a szkript is jelzi ennek a szervernek, hogy albumot írt, és milyen fájlformátumokban. Ez a --no-count kapcsolóval kikapcsolható.</p>
<p>A szerver ezekkel csak havi összesítéseket növel. Ezek nem tartalmaznak IP-címet vagy más, rád vonatkozó adatot, és tartósan megmaradnak. A számláláshoz az eszközödön semmit nem tárolunk. A demóalbum nem számít bele.</p>
<h3>Térkép</h3>
<p>Amikor megnyitsz egy albumot, a böngésződ a térképet közvetlenül az OpenFreeMaptől tölti le (Hyperknot Software Kft., 2724 Újlengyel, Petőfi Sándor utca 48.). Ha a helynevek szolgáltatása túlterhelt, a neveket is a térképadatokból állapítja meg. Az OpenFreeMap megkapja az IP-címedet, a böngésződ adatait, ennek a weboldalnak a címét és a megjelenített térképrészletet. A térképet a Cloudflare közvetíti, ezért adatok az EU-n kívüli országokba, így az USA-ba is kerülhetnek. Ennek alapját az EU általános szerződési feltételei adják. Bővebben: ${links.tiles}.</p>
<h3>Tárolás a böngésződben</h3>
<p>A Trailbook a böngésződben tárolja az albumaidat a fotókkal és helyekkel együtt (IndexedDB), valamint a választott nyelvet (Local Storage). Ezekhez nem férek hozzá. Ez a tárolás feltétlenül szükséges az általad kért funkcióhoz, ezért nem kell hozzá hozzájárulás (a német TDDDG 25. § (2) bekezdés 2. pontja). Az adatokat az album törlésével vagy a webhely adatainak törlésével távolíthatod el.</p>
<h3>Exportált albumok</h3>
<p>Az exportált fájl tartalmazza a fotóidat és a megállóid helyét, a Trailbook-fájl pedig minden fotó pontos helyét és idejét is. A GPX- és KML-fájlokban csak a megállók és a jegyzeteid vannak. Minden fájl a saját eszközödön készül, és te döntöd el, kinek adod oda. Aki internetkapcsolattal nyit meg egy exportált HTML-albumot, szintén az OpenFreeMaptől tölti le a térképet.</p>
<h3>Kapcsolat e-mailben</h3>
<p>Ha írsz nekem, az adataidat csak a válaszadáshoz használom, és törlöm, amint az ügy lezárult, és jogszabály nem írja elő a megőrzésüket.</p>
<h3>Jogalap</h3>
<p>Az adatkezelés jogalapja a jogos érdekem a GDPR 6. cikk (1) bekezdés f) pontja szerint: biztonságos, működő weboldal nyújtása azokkal a helynevekkel, látnivalókkal és térképekkel, amelyeket az album készítésekor használni szeretnél, az oldal használatának számszerű áttekintése, valamint az üzenetek megválaszolása. Nem kötelező adatot megadnod, de ezek nélkül az oldal, a térkép és a helynevek nem működnek. Automatizált döntéshozatal és profilalkotás nem történik.</p>
<h3>A jogaid</h3>
<p>Jogod van a hozzáféréshez, a helyesbítéshez, a törléshez, az adatkezelés korlátozásához és az adathordozhatósághoz (a GDPR 15–20. cikke). Ehhez elég egy üzenet a fenti címre. Panaszt is tehetsz egy adatvédelmi hatóságnál, például a saját lakóhelyeden vagy az enyémen.</p>
<p><strong>Tiltakozási jog: a saját helyzeteddel kapcsolatos okból bármikor tiltakozhatsz a jogos érdekemen alapuló adatkezelés ellen (GDPR 21. cikk).</strong></p>`,
  },
};

export const privacyPage = (o, fonts) => page("Datenschutz", `<p><a href="#de">Deutsch</a> · <a href="#en" lang="en">English</a> · <a href="#hu" lang="hu">Magyar</a></p>
${Object.entries(texts).map(([lang, t], i) => `<section id="${lang}" lang="${lang}"><h${i ? 2 : 1}>${t.title}</h${i ? 2 : 1}>${t.body(contact(o, t.phone))}</section>`).join("\n")}`, fonts);
