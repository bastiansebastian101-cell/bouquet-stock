'use strict';
// Starting values. The owner can change all of them inside the dashboard.

const PACKAGES = ['cafe', 'restaurant', 'hotel', 'premium'];

module.exports = {
  PACKAGES,
  settings: {
    prices: { cafe: 599, restaurant: 699, hotel: 999, premium: 1199 },
    delivery_fee: 50,
    commission: 20,
    weeks_per_month: 4,
    contact: { name: 'Sebin', phone: '+420 728 415 630', email: 'navazanocz@gmail.com' },
    sheet: {
      cs: `Před hovorem
- Podívejte se, o jaký podnik jde: hotel, restaurace, nebo kavárna.
- Zkontrolujte své záznamy, ať víte, zda už jste s nimi mluvili.
- Volejte mimo špičku. Do restaurací raději ne v době oběda.

Během hovoru
- Nejdřív zjistěte, kdo má na starosti výzdobu nebo nákup. Nabídku představte až této osobě.
- Mluvte klidně, zdvořile a stručně.
- Nabídněte první ukázkovou kytici zdarma a bez závazků.
- Když se to teď nehodí, zeptejte se, kdy můžete zavolat znovu.
- Když nemají zájem, poděkujte a hovor ukončete. Nikoho nepřemlouvejte.

Po hovoru
- Hned vyplňte záznam o hovoru, i když to nikdo nezvedl.
- Domluvenou ukázku zapište s datem a časem.
- Po uzavření prodeje přidejte objednávku.`,
      en: `Before the call
- Check what kind of place it is: hotel, restaurant or café.
- Look at your records to see if you have already spoken with them.
- Call outside busy hours. Avoid restaurants at lunch time.

During the call
- First find out who is responsible for decoration or purchasing. Present the offer only to that person.
- Be calm, polite and brief.
- Offer the first sample bouquet, free and with no obligation.
- If it is not a good moment, ask when you may call again.
- If they are not interested, thank them and end the call. Never persuade anyone.

After the call
- Fill in the call record right away, even if nobody answered.
- When a sample is agreed, enter its date and time.
- When a sale is closed, add the order.`,
    },
    faq: {
      cs: `Je první kytice opravdu zdarma?
Ano. První ukázková kytice je zdarma a zákazníka k ničemu nezavazuje.

Kdy se kytice rozvážejí?
Každé pondělí. Ukázku přivezeme v pondělí v 9:00, nebo v jiný domluvený čas v pondělí dopoledne.

Co se stane se starou kyticí?
Při každém pondělním doručení přivezeme novou kytici a starou odvezeme.

Mohu nabídnout slevu?
Ne. Platí jen ceny uvedené v tomto přehledu. Slevy ani nic navíc neslibujte.

Co když se zákazník zeptá na něco, co nevím?
Nic neslibujte. Řekněte, že odpověď zjistíte, a napište Sebinovi.

Kdy dostávám provizi?
Provize se počítá každý měsíc po celou dobu, kdy zákazník platí.`,
      en: `Is the first bouquet really free?
Yes. The first sample bouquet is free and the customer has no obligation.

When are bouquets delivered?
Every Monday. The sample is delivered on Monday at 9:00, or at another agreed time on Monday morning.

What happens to the old bouquet?
At every Monday delivery we bring a new bouquet and take the old one away.

Can I offer a discount?
No. Only the prices shown in this dashboard apply. Do not promise discounts or anything extra.

What if the customer asks something I do not know?
Do not promise anything. Say you will find out, and write to Sebin.

When do I get commission?
Commission is counted every month for as long as the customer keeps paying.`,
    },
  },
};
