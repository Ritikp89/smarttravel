const round5 = (amount) => Math.round(amount / 5) * 5;
const CITY_ALIASES = {
  delhi: 'new delhi',
  bombay: 'mumbai',
  bangalore: 'bengaluru',
  madras: 'chennai',
  calcutta: 'kolkata',
  cochin: 'kochi',
  mysore: 'mysuru',
  benares: 'varanasi',
  pondicherry: 'puducherry',
};

const normalizeCity = (city) => {
  const normalized = String(city || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();
  return CITY_ALIASES[normalized] || normalized;
};

const isSameCity = (first, second) => {
  const normalizedFirst = normalizeCity(first);
  return Boolean(normalizedFirst && normalizedFirst === normalizeCity(second));
};

const estimateEconomyReturnFare = ({ distanceKm, originCountry, destinationCountry }) => {
  const distance = Number(distanceKm);
  if (!Number.isFinite(distance) || distance <= 500 || !originCountry || !destinationCountry) return null;

  const crossBorder = String(originCountry).trim().toLowerCase()
    !== String(destinationCountry).trim().toLowerCase();
  const routeDistance = distance * 1.1;
  const estimate = crossBorder
    ? Math.max(100, 80 + routeDistance * 0.07)
    : Math.max(40, 20 + routeDistance * 0.055);

  return round5(estimate);
};

module.exports = { estimateEconomyReturnFare, isSameCity };
