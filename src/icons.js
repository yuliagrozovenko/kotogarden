const paw =
  '<path d="M22 35q10-16 20 0c11 16-5 12-10 11-7 0-19 4-10-11"/><ellipse cx="17" cy="28" rx="4" ry="6" transform="rotate(-27 17 28)"/><ellipse cx="26" cy="20" rx="4.3" ry="6"/><ellipse cx="38" cy="20" rx="4.3" ry="6"/><ellipse cx="47" cy="28" rx="4" ry="6" transform="rotate(27 47 28)"/>'
const star =
  'M32 4Q35 4 41 21L59 23Q63 24 60 28L47 40L50 56Q50 61 46 59L32 51L17 59Q13 61 14 56L17 40L4 28Q0 24 5 23L23 21Q29 4 32 4Z'
const icons = {
  music:
    '<path d="M22 13L55 6V43H49V20L28 25V49H22Z"/><ellipse cx="17" cy="49" rx="11" ry="9" transform="rotate(-17 17 49)"/><ellipse cx="44" cy="43" rx="11" ry="9" transform="rotate(-17 44 43)"/>',
  clock:
    '<path d="M26 5H38M32 6V13M49 16L54 11" fill="none" stroke="#ffb729" stroke-width="6"/><circle cx="32" cy="36" r="23" fill="#fff5d7" stroke="#ffb729" stroke-width="5"/><path d="M32 21V36L42 42" fill="none" stroke="#8b4218" stroke-width="5"/>',
  padlock:
    '<path d="M16 27V21A16 16 0 0 1 48 21V27" fill="none" stroke="#ffda75" stroke-width="7"/><rect x="8" y="24" width="48" height="34" rx="9" fill="url(#gold)" stroke="#713215" stroke-width="3"/><path fill="#8b441c" d="M28 42A6 6 0 1 1 36 42L38 51H26Z"/>',
  plan: '<path d="M7 14Q16 10 26 12L27 8Q28 5 32 5Q36 5 37 8L38 12Q48 10 57 14L53 55Q52 59 48 59H16Q12 59 11 55Z" fill="#8f4a27" stroke="#572d17" stroke-width="3"/><path d="M13 18H51L48 52H16Z" fill="#fff3cd"/><path d="M22 13H42L40 23H24Z" fill="#e69e31" stroke="#986021" stroke-width="2"/><path d="M20 33L23 36L29 29M20 45L23 48L29 41" fill="none" stroke="#4f922d" stroke-width="3.3"/><path d="M34 33H44M34 45H44" fill="none" stroke="#a8642a" stroke-width="3"/>',

  soil: '<path d="M7 39Q32 17 57 39L52 55H12Z" fill="#9e612f" stroke="#542f20" stroke-width="3"/><path d="M14 43Q24 35 33 42M32 46Q42 36 52 43" fill="none" stroke="#e8aa55" stroke-width="3"/><path d="M31 38V21" stroke="#496a2c" stroke-width="4"/><path d="M32 28Q13 30 14 12Q30 11 32 28M31 24Q30 8 50 9Q49 24 31 24Z" fill="#9ad34d" stroke="#346434" stroke-width="2"/>',
  drop: '<path d="M31 3Q35 3 39 13C45 23 57 32 57 43C57 54 46 62 32 62S7 54 7 43C7 33 18 23 25 13Z" fill="#e1fff5" stroke="#206e71" stroke-width="4"/><path d="M17 44Q14 39 22 31" fill="none" stroke="#79cfc9" stroke-width="4"/>',
  seal: '<path d="M32 4L58 17V47L32 60L6 47V17Z" fill="#d5ddff" stroke="#3b49a7" stroke-width="4"/><path d="M32 10L50 20V43L32 54L14 43V20Z" fill="#f3f5ff" stroke="#95a7f4" stroke-width="3"/>',

  flower:
    '<g fill="currentColor">' +
    [0, 72, 144, 216, 288]
      .map((angle) => '<ellipse cx="32" cy="18" rx="13" ry="16" transform="rotate(' + angle + ' 32 32)"/>')
      .join('') +
    '</g><circle cx="32" cy="32" r="10" fill="#ffce39" stroke="#a45710" stroke-width="2"/>',
  key: '<circle cx="20" cy="21" r="13" fill="none" stroke="currentColor" stroke-width="10"/><path d="M29 30 55 56M49 49 56 42M40 40 47 33" stroke="currentColor" stroke-width="9"/>',
  ice: '<path d="M32 3V61M7 17 57 47M7 47 57 17M25 9 32 16 39 9M25 55 32 48 39 55M9 26 18 24 16 15M48 49 46 40 55 38M16 49 18 40 9 38M55 26 46 24 48 15" stroke="currentColor" stroke-width="5" fill="none"/>',
  star:
    '<path d="' +
    star +
    '" fill="url(#gold)" stroke="#9e5010" stroke-width="3"/><path d="M32 9 25 25 10 26 26 31Z" fill="#fff89f"/>',
  coin:
    '<circle cx="32" cy="33" r="30" fill="#db7909" stroke="#984703" stroke-width="2"/><circle cx="32" cy="30" r="28" fill="url(#gold)" stroke="#ffed83" stroke-width="2"/><circle cx="32" cy="30" r="22.5" stroke="#e38b0b" fill="url(#gold)" stroke-width="2.5"/><g fill="#cc720a">' +
    paw +
    '</g><path d="M12 16Q17 8 26 8" stroke="#fff" stroke-width="3.5" fill="none"/>',
  leaves:
    '<g stroke="#36792b" stroke-width="2.1" fill="url(#leaf)"><path d="M58 50Q18 57 11 11Q54 5 58 50Z"/><path d="M55 52Q18 69 5 38Q33 28 55 52Z"/></g><path d="M19 18Q44 22 54 46Q31 22 19 18 M13 43Q36 42 46 51Z" fill="#e1fa53"/>',
  gear: '<path fill-rule="evenodd" d="M25 5Q32 3 39 5L41 12 46 15 53 13 60 25 55 30V35L60 40 53 52 46 50 41 53 39 60H25L23 53 18 50 11 52 4 40 9 35V30L4 25 11 13 18 15 23 12ZM32 21A11 11 0 1 0 32 43A11 11 0 1 0 32 21"/>',
  sound:
    '<path d="M5 24Q5 21 9 21H17L30 10Q35 6 35 12V52Q35 58 30 54L17 43H9Q5 43 5 40Z"/><path d="M43 22Q51 32 43 42M51 13Q67 32 51 51" fill="none" stroke="currentColor" stroke-width="6"/>',
  muted:
    '<path d="M5 24Q5 21 9 21H17L30 10Q35 6 35 12V52Q35 58 30 54L17 43H9Q5 43 5 40Z"/><path d="M43 24L59 40M59 24L43 40" fill="none" stroke="currentColor" stroke-width="6"/>',
  undo: '<path d="M5 24 26 6Q29 4 29 9V17C66 15 72 58 29 57 24 57 19 54 17 51Q16 49 19 49C50 54 54 27 29 30V40Q29 44 25 41L5 27Q3 25 5 24Z"/>',
  shuffle:
    '<path fill="none" stroke="currentColor" stroke-width="8" d="M6 17C26 17 26 47 47 47M6 47C26 47 26 17 47 17"/><path d="M43 6Q43 3 46 5L61 15Q64 17 61 19L46 29Q43 31 43 28ZM43 36Q43 33 46 35L61 45Q64 47 61 49L46 59Q43 61 43 58Z"/>',
  magic:
    '<path d="M9 55 41 23" stroke="#fff" fill="none" stroke-width="10"/><path d="M12 52 37 27" stroke="#95e5ff" fill="none" stroke-width="4"/><g transform="translate(24 0) scale(.62) rotate(12 32 32)"><path fill="url(#gold)" stroke="#fff6ad" stroke-width="3" d="' +
    star +
    '"/></g><path d="M15 5 18 14 26 17 18 20 15 29 12 20 4 17 12 14ZM48 40 51 48 59 51 51 53 48 62 45 53 37 51 45 48Z"/>',
  map: '<g stroke="#843e16" stroke-width="2.5" stroke-linejoin="round"><path fill="#fff0b0" d="M6 16 24 9 40 16 57 9 62 49 42 57 23 50 2 56Z"/><path d="M24 9 23 50 42 57 40 16Z" fill="#f3bd6c"/><path d="M9 28 21 22 20 44 7 49ZM45 38 55 31 56 46 45 50Z" fill="url(#leaf)" stroke="none"/><path d="M14 37Q21 27 28 40T47 29" fill="none" stroke-dasharray="3 5" stroke-width="3"/><path fill="#ff5441" d="M42 33Q17 5 42 3Q67 4 42 33Z"/><circle cx="42" cy="14" r="5" stroke="none" fill="#fff6da"/></g>',
  close: '<path d="M15 15 49 49M15 49 49 15" stroke="currentColor" stroke-width="10"/>',
  lock: '<rect x="11" y="25" width="42" height="32" rx="8"/><path d="M20 26V19A12 12 0 0 1 44 19V26" fill="none" stroke="currentColor" stroke-width="7"/>',
}
export function icon(name) {
  return (
    '<svg viewBox="0 0 64 64" aria-hidden="true" fill="currentColor" stroke-linejoin="round" stroke-linecap="round">' +
    icons[name] +
    '</svg>'
  )
}

export function paintIcons() {
  document.body.insertAdjacentHTML(
    'afterbegin',
    '<svg aria-hidden="true" width="0" height="0" style="position:absolute"><defs><linearGradient id="gold" x2="0.2" y2="1"><stop stop-color="#fffad0"/><stop offset=".36" stop-color="#ffe634"/><stop offset="1" stop-color="#ffa608"/></linearGradient><linearGradient id="leaf" x2="0.4" y2="1"><stop stop-color="#d9f644"/><stop offset=".45" stop-color="#87d41d"/><stop offset="1" stop-color="#45a216"/></linearGradient></defs></svg>'
  )
  document.querySelectorAll('[data-icon]').forEach((el) => {
    el.innerHTML = icon(el.dataset.icon)
  })
}
