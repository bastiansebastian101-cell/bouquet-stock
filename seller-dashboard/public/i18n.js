'use strict';
// Every text of the dashboard: key: [Czech, English]
const TEXTS = {
  seller_area: ['Přehled pro prodejce', 'Seller dashboard'], login_title: ['Přihlášení', 'Log in'], login_name: ['Jméno', 'Name'], password: ['Heslo', 'Password'],
  login_button: ['Přihlásit se', 'Log in'], login_help: ['Jméno a heslo vám dal Sebin. Zapomněli jste heslo? Napište mu.', 'Sebin gave you your name and password. Forgot the password? Write to him.'],
  show: ['Zobrazit', 'Show'], hide: ['Skrýt', 'Hide'], logout: ['Odhlásit se', 'Log out'], change_password: ['Změnit heslo', 'Change password'], account: ['Účet', 'Account'],
  old_password: ['Současné heslo', 'Current password'], new_password: ['Nové heslo', 'New password'], password_hint: ['Alespoň 8 znaků', 'At least 8 characters'],
  save: ['Uložit', 'Save'], cancel: ['Zrušit', 'Cancel'], close: ['Zavřít', 'Close'], edit: ['Upravit', 'Edit'], delete: ['Smazat', 'Delete'], add: ['Přidat', 'Add'],
  saved: ['Uloženo', 'Saved'], deleted: ['Smazáno', 'Deleted'], copied: ['Zkopírováno', 'Copied'], more: ['Zobrazit další', 'Show more'], loading: ['Načítám…', 'Loading…'],
  all: ['Vše', 'All'], yes: ['Ano', 'Yes'], no: ['Ne', 'No'], optional: ['nepovinné', 'optional'], actions: ['Akce', 'Actions'],

  tab_overview: ['Přehled', 'Overview'], tab_training: ['Školení', 'Training'], tab_places: ['Místa', 'Places'], tab_records: ['Hovory', 'Calls'], tab_orders: ['Objednávky', 'Orders'],

  hotel: ['Hotel', 'Hotel'], restaurant: ['Restaurace', 'Restaurant'], cafe: ['Kavárna', 'Café'], other: ['Jiné', 'Other'], premium: ['Premium', 'Premium'],
  s_new: ['Nové', 'New'], s_follow_up: ['Navázat', 'Need follow-up'], s_callback: ['Zavolat zpět', 'Callback'], s_sample_booked: ['Domluvena ukázka', 'Sample booked'],
  s_closed: ['Prodej uzavřen', 'Sale closed'], s_not_interested: ['Nemá zájem', 'Not interested'], s_no_answer: ['Nezvedá', 'No answer'],
  s_sample: ['Ukázka', 'Sample'], s_active: ['Aktivní', 'Active'], s_paused: ['Pozastaveno', 'Paused'], s_cancelled: ['Zrušeno', 'Cancelled'],

  // Training
  training_title: ['Jak to funguje', 'How it works'], training_lead: ['Každé pondělí doručíme novou čerstvou kytici a starou odvezeme. Pro hotely, restaurace a kavárny v Českých Budějovicích.', 'Every Monday we deliver a fresh new bouquet and take the old one. For hotels, restaurants and cafés in České Budějovice.'],
  step1: ['Najděte odpovědnou osobu', 'Find the responsible person'], step1_text: ['Než cokoli nabídnete, zjistěte, kdo o výzdobě nebo nákupu rozhoduje: majitel, manažer nebo provozní.', 'Before you offer anything, find out who decides about decoration or purchasing: the owner or the manager.'],
  step2: ['Nabídněte ukázku zdarma', 'Offer the free sample'], step2_text: ['První ukázková kytice je zdarma a bez závazků.', 'The first sample bouquet is free, with no obligation.'],
  step3: ['Domluvte pondělní doručení', 'Agree on the Monday delivery'], step3_text: ['Ukázku přivezeme v pondělí v 9:00, nebo v individuální čas v pondělí dopoledne.', 'We deliver the sample on Monday at 9:00, or at an individual time on Monday morning.'],
  step4: ['Vysvětlete předplatné a ceny', 'Explain the subscription and prices'], step4_text: ['Každé pondělí nová kytice, starou odvezeme. Říkejte jen ceny z tabulky níže.', 'A new bouquet every Monday, and we take the old one. Quote only the prices in the table below.'],
  step5: ['Zapište každý hovor', 'Report after every call'], step5_text: ['Hned po hovoru přidejte záznam, i když nikdo nezvedl.', 'Add a record right after the call, even when nobody answered.'],
  step6: ['Uzavřený prodej zadejte jako objednávku', 'Enter a closed sale as an order'], step6_text: ['Sebin ji hned uvidí a zařadí do pondělního rozvozu.', 'Sebin sees it right away and adds it to the Monday delivery.'],
  prices: ['Ceny za týden', 'Prices per week'], delivery_each: ['Doprava za každé doručení', 'Delivery, per delivery'], commission_title: ['Vaše provize', 'Your commission'],
  commission_big: ['{n} % každý měsíc', '{n}% every month'], commission_text: ['Dostáváte ji opakovaně, dokud zákazník platí.', 'You receive it again and again while the customer keeps paying.'],
  commission_example: ['1 hotel = asi {a} měsíčně', '1 hotel = about {a} per month'], commission_example10: ['10 hotelů = asi {a} měsíčně', '10 hotels = about {a} per month'],
  commission_how: ['Počítá se z ceny kytic bez dopravy, měsíc = {n} týdny.', 'Counted from the bouquet price without delivery, month = {n} weeks.'],
  rules: ['Pravidla', 'Rules'], rule1: ['Buďte vždy zdvořilí a profesionální.', 'Always be polite and professional.'], rule2: ['Nikdy na nikoho netlačte.', 'Never push anyone.'],
  rule3: ['Neslibujte slevy.', 'Do not promise discounts.'], rule4: ['Neslibujte nic navíc.', 'Do not make extra promises.'], rule5: ['Nejdřív najděte odpovědnou osobu, teprve pak představte nabídku.', 'Find the responsible person first, then present the offer.'],
  video: ['Školicí video', 'Training video'], no_video: ['Video zatím není k dispozici.', 'There is no video yet.'], add_video: ['Přidat video', 'Add video'], replace_video: ['Vyměnit video', 'Replace video'], open_video: ['Otevřít video', 'Open video'],
  video_title: ['Název videa', 'Video title'], video_url: ['Odkaz na video', 'Video link'], video_url_hint: ['YouTube, Vimeo nebo přímý odkaz. Musí začínat https://', 'YouTube, Vimeo or a direct link. Must start with https://'],
  video_file: ['Nebo nahrajte soubor', 'Or upload a file'], video_file_hint: ['Nejlépe MP4, nejvýše 1 GB', 'MP4 works best, up to 1 GB'], uploading: ['Nahrávám {n} %', 'Uploading {n}%'],
  sheet: ['Pokyny', 'Instruction sheet'], faq: ['Časté otázky', 'FAQ'], sheet_hint: ['Řádek začínající pomlčkou je odrážka. Ostatní řádky jsou nadpisy.', 'A line starting with a dash is a bullet. Other lines are headings.'],
  faq_hint: ['Otázka na jednom řádku, odpověď pod ní. Mezi otázkami nechte prázdný řádek.', 'Question on one line, answer below it. Leave an empty line between questions.'], czech: ['Česky', 'Czech'], english: ['Anglicky', 'English'],
  contact_title: ['Potřebujete poradit?', 'Need help?'], call: ['Zavolat', 'Call'], email: ['E-mail', 'Email'],
  edit_prices: ['Upravit ceny a kontakt', 'Edit prices and contact'], prices_hint: ['Nové ceny platí jen pro nové objednávky. Stávající objednávky si nechají svou cenu.', 'New prices apply only to new orders. Existing orders keep their price.'], commission_percent: ['Provize (%)', 'Commission (%)'], contact_name: ['Jméno kontaktu', 'Contact name'],

  // Places
  places_title: ['Moje místa', 'My places'], places_title_owner: ['Místa', 'Places'], add_place: ['Přidat místo', 'Add place'], edit_place: ['Upravit místo', 'Edit place'], import: ['Import z Excelu / CSV', 'Import Excel / CSV'],
  search: ['Hledat název, adresu, telefon…', 'Search name, address, phone…'], place_name: ['Název místa', 'Place name'], place: ['Místo', 'Place'], type: ['Typ', 'Type'], address: ['Adresa', 'Address'], phone: ['Telefon', 'Phone'], contact_person: ['Kontaktní osoba', 'Contact person'],
  status: ['Stav', 'Status'], seller: ['Prodejce', 'Seller'], unassigned: ['Nepřiřazeno', 'Not assigned'], note: ['Poznámka', 'Note'], no_places: ['Zatím tu nejsou žádná místa.', 'No places here yet.'], no_places_seller: ['Sebin vám zatím nepřiřadil žádná místa.', 'Sebin has not assigned you any places yet.'], no_match: ['Nic neodpovídá hledání.', 'Nothing matches your search.'],
  record_call: ['Zapsat hovor', 'Record call'], all_types: ['Všechny typy', 'All types'], all_statuses: ['Všechny stavy', 'All statuses'], all_sellers: ['Všichni prodejci', 'All sellers'],
  selected: ['Vybráno: {n}', 'Selected: {n}'], assign_to: ['Přiřadit prodejci', 'Assign to seller'], assign: ['Přiřadit', 'Assign'], select_all: ['Vybrat vše zobrazené', 'Select all shown'], clear: ['Zrušit výběr', 'Clear selection'],
  import_file: ['Soubor (.xlsx nebo .csv)', 'File (.xlsx or .csv)'], import_hint: ['První řádek musí obsahovat názvy sloupců: Název, Typ, Adresa, Telefon, Kontaktní osoba, Poznámka, Prodejce. Povinný je jen Název.', 'The first row must have column names: Name, Type, Address, Phone, Contact person, Note, Seller. Only Name is required.'],
  import_done: ['Přidáno míst: {a}. Přeskočeno, protože už existují: {d}. Bez názvu: {n}.', 'Places added: {a}. Skipped because they already exist: {d}. Without a name: {n}.'], import_unknown: ['Neznámí prodejci v souboru: {s}', 'Unknown sellers in the file: {s}'],
  del_place: ['Smazat místo „{n}“? Záznamy a objednávky zůstanou.', 'Delete the place “{n}”? Its records and orders will stay.'],

  // Records
  records_title: ['Záznamy hovorů', 'Call records'], add_record: ['Přidat záznam', 'Add record'], edit_record: ['Upravit záznam', 'Edit record'], follow_ups: ['Navázat', 'Follow-ups'], all_records: ['Všechny záznamy', 'All records'],
  overdue: ['Po termínu', 'Overdue'], due_today: ['Dnes', 'Today'], upcoming: ['Nadcházející', 'Upcoming'], no_follow_ups: ['Žádné hovory k navázání.', 'No follow-ups waiting.'], no_records: ['Zatím žádné záznamy. Přidejte první hned po hovoru.', 'No records yet. Add the first one right after a call.'],
  other_place: ['Jiné místo (napsat)', 'Other place (type it)'], person: ['Odpovědná osoba', 'Responsible person'], called_at: ['Datum a čas hovoru', 'Date and time of the call'], called: ['Volali jste?', 'Called?'], said: ['Co řekli', 'What they said'],
  result: ['Výsledek', 'Result'], sample_at: ['Datum a čas ukázky', 'Sample date and time'], sample_hint: ['Pondělí dopoledne, obvykle 9:00', 'Monday morning, usually 9:00'], package_interest: ['Zájem o balíček', 'Package interested in'], follow_up_date: ['Kdy znovu navázat', 'Next follow-up date'],
  date: ['Datum', 'Date'], not_called: ['Nevoláno', 'Not called'], del_record: ['Smazat tento záznam?', 'Delete this record?'], now_order: ['Záznam uložen. Teď zadejte objednávku.', 'Record saved. Now enter the order.'],

  // Orders
  orders_title: ['Objednávky', 'Orders'], add_order: ['Přidat objednávku', 'Add order'], edit_order: ['Upravit objednávku', 'Edit order'], monday_list: ['Pondělní rozvoz', 'Monday delivery'], order_list: ['Seznam', 'List'],
  customer: ['Zákazník / místo', 'Customer / place'], package: ['Balíček', 'Package'], bouquets: ['Kytic týdně', 'Bouquets per week'], delivery_fee: ['Doprava', 'Delivery fee'], bouquet_price: ['Cena kytice', 'Bouquet price'], weekly: ['Týdně', 'Weekly'], monthly: ['Měsíčně', 'Monthly'],
  commission: ['Provize', 'Commission'], commission_month: ['Provize měsíčně', 'Monthly commission'], delivery_time: ['Čas pondělního doručení', 'Monday delivery time'], delivery_place: ['Místo předání', 'Where to hand it over'], delivery_place_hint: ['Např. recepce, bar, zadní vchod', 'E.g. reception, bar, back door'], start_date: ['Začátek', 'Start date'],
  no_orders: ['Zatím žádné objednávky.', 'No orders yet.'], del_order: ['Smazat objednávku „{n}“? Nejde to vrátit.', 'Delete the order “{n}”? This cannot be undone.'], my_commission: ['Moje provize za měsíc', 'My monthly commission'], active_only: ['Z aktivních objednávek', 'From active orders'], sample_free: ['Ukázka je zdarma. Ceny platí, až bude objednávka aktivní.', 'The sample is free. Prices apply once the order is active.'],
  new_orders: ['Nové objednávky', 'New orders'], flag_new: ['NOVÁ', 'NEW'], flag_changed: ['ZMĚNĚNA', 'CHANGED'], mark_seen: ['Mám přečteno', 'Mark as seen'], mark_all_seen: ['Vše přečteno', 'Mark all as seen'], view: ['Zobrazit', 'View'], new_orders_n: ['Nové nebo změněné objednávky: {n}', 'New or changed orders: {n}'],
  monday: ['Pondělí', 'Monday'], previous: ['Předchozí', 'Previous'], next: ['Další', 'Next'], print: ['Vytisknout', 'Print'], stops: ['Zastávek: {n}', 'Stops: {n}'], bouquets_n: ['Kytic: {n}', 'Bouquets: {n}'], free_samples: ['Ukázka zdarma', 'Free sample'], take_old: ['Odvézt starou kytici', 'Take the old bouquet'], first_delivery: ['První doručení', 'First delivery'], no_deliveries: ['Na toto pondělí není nic k rozvozu.', 'Nothing to deliver on this Monday.'], map: ['Mapa', 'Map'], from_call: ['Domluveno v hovoru', 'Agreed on a call'],

  // Overview
  overview_title: ['Přehled firmy', 'Business overview'], sellers: ['Prodejci', 'Sellers'], calls_made: ['Uskutečněné hovory', 'Calls made'], need_follow: ['K navázání', 'Follow-ups needed'], samples_booked: ['Domluvené ukázky', 'Samples booked'], sales_closed: ['Uzavřené prodeje', 'Sales closed'], active_customers: ['Aktivní zákazníci', 'Active customers'],
  weekly_revenue: ['Tržby za týden', 'Weekly revenue'], monthly_revenue: ['Tržby za měsíc', 'Monthly revenue'], commission_total: ['Provize k výplatě za měsíc', 'Commission to pay per month'],
  add_seller: ['Přidat prodejce', 'Add seller'], edit_seller: ['Upravit prodejce', 'Edit seller'], reset_password: ['Nové heslo', 'Reset password'], remove_seller: ['Odebrat', 'Remove'], restore: ['Obnovit', 'Restore'], removed: ['Odebrán', 'Removed'], no_sellers: ['Zatím žádní prodejci. Přidejte prvního.', 'No sellers yet. Add the first one.'],
  c_places: ['Místa', 'Places'], c_calls: ['Hovory', 'Calls'], c_records: ['Záznamy', 'Records'], c_samples: ['Ukázky', 'Samples'], c_closed: ['Uzavřeno', 'Closed'], c_orders: ['Objednávky', 'Orders'], last_activity: ['Poslední aktivita', 'Last activity'], never: ['Zatím žádná', 'None yet'],
  seller_name: ['Jméno (tím se prodejce přihlásí)', 'Name (the seller logs in with it)'], generate: ['Vytvořit jiné', 'Generate another'], seller_ready: ['Přístup je připraven', 'The login is ready'], seller_ready_text: ['Pošlete prodejci tento text. Heslo se už znovu nezobrazí.', 'Send this text to the seller. The password will not be shown again.'], copy: ['Zkopírovat', 'Copy'],
  invite: ['Přehled pro prodejce navazano.cz\nOdkaz: {u}\nJméno: {n}\nHeslo: {p}', 'navazano.cz seller dashboard\nLink: {u}\nName: {n}\nPassword: {p}'],
  del_seller: ['Odebrat prodejce „{n}“? Už se nepřihlásí a jeho místa budou nepřiřazená. Záznamy a objednávky zůstanou.', 'Remove the seller “{n}”? They can no longer log in and their places become unassigned. Records and orders stay.'],
  export_title: ['Export a záloha', 'Export and backup'], export_text: ['Stáhněte si data do Excelu. Zálohu celé databáze si ukládejte pravidelně na bezpečné místo.', 'Download your data for Excel. Save a backup of the whole database regularly in a safe place.'], backup: ['Stáhnout zálohu', 'Download backup'],
  sample_banner: ['V přehledu jsou ukázková data (5 hotelů).', 'The dashboard contains sample data (5 hotels).'], sample_delete: ['Smazat ukázková data', 'Delete sample data'], sample_confirm: ['Smazat všechna ukázková data? Vaše vlastní data zůstanou.', 'Delete all sample data? Your own data will stay.'],

  // Errors
  e_required: ['Vyplňte prosím toto pole.', 'Please fill in this field.'], e_too_long: ['Text je příliš dlouhý.', 'The text is too long.'], e_bad_number: ['Zadejte celé číslo ve správném rozsahu.', 'Enter a whole number in the allowed range.'], e_bad_date: ['Zadejte platné datum a čas.', 'Enter a valid date and time.'], e_bad_email: ['Zkontrolujte e-mailovou adresu.', 'Check the email address.'],
  e_sample_monday: ['Ukázky rozvážíme jen v pondělí dopoledne (před 12:00).', 'Samples are delivered only on Monday morning (before 12:00).'], e_bad_login: ['Jméno nebo heslo nesouhlasí.', 'The name or password is not correct.'], e_too_many: ['Příliš mnoho pokusů. Zkuste to znovu za 15 minut.', 'Too many attempts. Try again in 15 minutes.'], e_short_password: ['Heslo musí mít alespoň 8 znaků.', 'The password needs at least 8 characters.'], e_wrong_password: ['Současné heslo nesouhlasí.', 'The current password is not correct.'],
  e_name_taken: ['Toto jméno už někdo používá. Zvolte jiné.', 'This name is already used. Choose another.'], e_bad_url: ['Odkaz musí začínat https://', 'The link must start with https://'], e_bad_video: ['Vyberte video MP4, MOV nebo WebM.', 'Choose an MP4, MOV or WebM video.'], e_too_big: ['Soubor je příliš velký.', 'The file is too big.'], e_bad_file: ['Soubor se nepodařilo přečíst. Uložte ho jako .xlsx nebo .csv.', 'The file could not be read. Save it as .xlsx or .csv.'],
  e_old_excel: ['Starý formát .xls neumíme. V Excelu ho uložte jako .xlsx.', 'The old .xls format is not supported. Save it as .xlsx in Excel.'], e_no_name_column: ['V prvním řádku chybí sloupec „Název“.', 'The first row has no “Name” column.'], e_not_found: ['Položka už neexistuje.', 'This item no longer exists.'], e_forbidden: ['K tomu nemáte oprávnění.', 'You are not allowed to do this.'], e_login: ['Přihlaste se prosím znovu.', 'Please log in again.'],
  e_offline: ['Nejste připojeni k internetu. Zkuste to znovu, nic se neztratilo.', 'No internet connection. Try again, nothing was lost.'], e_server: ['Něco se nepovedlo. Zkuste to znovu.', 'Something went wrong. Please try again.'],
};
let lang = localStorage.getItem('lang') === 'en' ? 'en' : 'cs';
function t(key, values = {}) {
  const text = TEXTS[key]?.[lang === 'en' ? 1 : 0] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
}
