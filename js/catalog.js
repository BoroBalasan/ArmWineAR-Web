// Renders wine cards on the homepage from catalog.json (Firebase or local)
const CATALOG_URL =
  "https://firebasestorage.googleapis.com/v0/b/armwinear.firebasestorage.app/o/catalog.json?alt=media";

const FALLBACK_WINES = [
  { id:"AramLabel",   shopUrl:"https://armwine.am",
    name_en:"Aram",   name_hy:"Արամ",   name_ru:"Арам",
    desc_en:"A bold red wine honouring the legendary Armenian king.",
    desc_hy:"Կարմիր գինի հայ արքայի պատվին։",
    desc_ru:"Насыщенное красное вино в честь армянского царя." },
  { id:"PapLabel",    shopUrl:"https://armwine.am",
    name_en:"Pap",    name_hy:"Պապ",    name_ru:"Пап",
    desc_en:"A vibrant wine celebrating King Pap of Armenia.",
    desc_hy:"Կենսուռ գինի հայ Պապ արքայի պատվին։",
    desc_ru:"Яркое вино в честь армянского царя Папа." },
  { id:"TigranLabel", shopUrl:"https://armwine.am",
    name_en:"Tigran", name_hy:"Տիգրան", name_ru:"Тигран",
    desc_en:"Elegant power named for the founder of Tigranakert.",
    desc_hy:"Հզոր եւ էլեգանտ, Տիգրանակերտ հիմնողի անունով։",
    desc_ru:"Элегантное и мощное, в честь основателя Тиграны." },
];

function getWineName(wine, lang) {
  return wine[`name_${lang}`] || wine.name_en;
}
function getWineDesc(wine, lang) {
  return wine[`desc_${lang}`] || wine.desc_en;
}

function renderCards(wines) {
  const container = document.getElementById("cards");
  if (!container) return;
  container.innerHTML = "";

  wines.forEach(wine => {
    const lang = currentLang || "en";
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="card-img-wrap">
        <img src="assets/images/${wine.id}.jpg" alt="${getWineName(wine,"en")}"
             onerror="this.style.display='none'" />
      </div>
      <div class="card-body">
        <h3 class="card-name">${getWineName(wine, lang)}</h3>
        <p  class="card-desc">${getWineDesc(wine, lang)}</p>
        <a  class="card-shop" href="${wine.shopUrl}" target="_blank">${t("shopBtn")}</a>
      </div>`;
    container.appendChild(card);
  });
}

async function loadCatalog() {
  try {
    const res  = await fetch(CATALOG_URL);
    const json = await res.json();
    const wines = Array.isArray(json) ? json : (json.wines || []);
    renderCards(wines.length ? wines : FALLBACK_WINES);
  } catch {
    renderCards(FALLBACK_WINES);
  }
}

document.addEventListener("DOMContentLoaded", loadCatalog);

// Re-render cards when language changes
const _origApplyLang = window.applyLang;
window.applyLang = function(lang) {
  _origApplyLang(lang);
  loadCatalog();
};
