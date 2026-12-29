'use strict';
const { writeCsv, writeXlsx } = require('./sheets');
const { today } = require('./util');

const WORDS = {
  hotel: ['Hotel', 'Hotel'], restaurant: ['Restaurace', 'Restaurant'], cafe: ['Kavárna', 'Café'], other: ['Jiné', 'Other'], premium: ['Premium', 'Premium'],
  new: ['Nové', 'New'], follow_up: ['Navázat', 'Need follow-up'], callback: ['Zavolat zpět', 'Callback'], sample_booked: ['Domluvena ukázka', 'Sample booked'],
  closed: ['Prodej uzavřen', 'Sales closed'], not_interested: ['Nemá zájem', 'Not interested'], no_answer: ['Nezvedá', 'No answer'],
  sample: ['Ukázka', 'Sample'], active: ['Aktivní', 'Active'], paused: ['Pozastaveno', 'Paused'], cancelled: ['Zrušeno', 'Cancelled'],
};

// Column: [Czech title, English title, field, kind of value]
const COLUMNS = {
  places: [
    ['Název', 'Name', 'name'], ['Typ', 'Type', 'type', 'word'], ['Adresa', 'Address', 'address'], ['Telefon', 'Phone', 'phone'],
    ['Kontaktní osoba', 'Contact person', 'contact'], ['Stav', 'Status', 'status', 'word'], ['Prodejce', 'Seller', 'seller_id', 'user'], ['Poznámka', 'Note', 'note'],
  ],
  records: [
    ['Datum a čas', 'Date and time', 'called_at', 'date'], ['Prodejce', 'Seller', 'seller_id', 'user'], ['Místo', 'Place', 'place_name'], ['Telefon', 'Phone', 'phone'],
    ['Odpovědná osoba', 'Responsible person', 'person'], ['Voláno', 'Called', 'called', 'yes'], ['Co řekli', 'What they said', 'said'],
    ['Stav', 'Status', 'status', 'word'], ['Ukázka', 'Sample', 'sample_at', 'date'], ['Balíček', 'Package', 'package', 'word'],
    ['Navázat dne', 'Follow-up date', 'follow_up'], ['Poznámka', 'Note', 'note'],
  ],
  orders: [
    ['Přidáno', 'Added', 'created_at', 'date'], ['Prodejce', 'Seller', 'seller_id', 'user'], ['Zákazník', 'Customer', 'place_name'], ['Kontaktní osoba', 'Contact person', 'contact'],
    ['Telefon', 'Phone', 'phone'], ['E-mail', 'Email', 'email'], ['Adresa', 'Address', 'address'], ['Balíček', 'Package', 'package', 'word'],
    ['Cena kytice (Kč)', 'Bouquet price (CZK)', 'price'], ['Kytic týdně', 'Bouquets per week', 'bouquets'], ['Doprava (Kč)', 'Delivery (CZK)', 'delivery_fee'],
    ['Týdně (Kč)', 'Weekly (CZK)', 'weekly'], ['Měsíčně (Kč)', 'Monthly (CZK)', 'monthly'], ['Provize měsíčně (Kč)', 'Monthly commission (CZK)', 'commission'],
    ['Stav', 'Status', 'status', 'word'], ['Začátek', 'Start date', 'start_date'], ['Čas doručení', 'Delivery time', 'delivery_time'],
    ['Místo předání', 'Delivery place', 'delivery_place'], ['Poznámka', 'Note', 'note'],
  ],
  sellers: [
    ['Prodejce', 'Seller', 'name'], ['Telefon', 'Phone', 'phone'], ['Aktivní', 'Active', 'active', 'yes'], ['Místa', 'Places', 'places'], ['Hovory', 'Calls', 'calls'],
    ['Záznamy', 'Records', 'records'], ['Ukázky', 'Samples', 'samples'], ['Uzavřené prodeje', 'Closed sales', 'closed'], ['Objednávky', 'Orders', 'orders'],
    ['Aktivní zákazníci', 'Active customers', 'customers'], ['Provize měsíčně (Kč)', 'Monthly commission (CZK)', 'commission'], ['Poslední aktivita', 'Last activity', 'last_activity', 'date'],
  ],
};
const FILES = { places: ['mista', 'places'], records: ['zaznamy', 'records'], orders: ['objednavky', 'orders'], sellers: ['prodejci', 'sellers'] };

function buildExport({ what, format, lang, rows, names }) {
  const l = lang === 'en' ? 1 : 0;
  const show = {
    word: (v) => WORDS[v]?.[l] ?? '', user: (v) => names.get(v) ?? '', date: (v) => (v ?? '').replace('T', ' '),
    yes: (v) => (v ? ['Ano', 'Yes'] : ['Ne', 'No'])[l],
  };
  const columns = COLUMNS[what];
  const table = [columns.map((c) => c[l]), ...rows[what].map((row) => columns.map(([, , field, kind]) => (kind ? show[kind](row[field]) : row[field])))];
  const name = FILES[what][l];
  return {
    $file: format === 'csv' ? writeCsv(table) : writeXlsx(table, name), $name: `${name}-${today()}.${format}`,
    $type: format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

module.exports = { buildExport };
