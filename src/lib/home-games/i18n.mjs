// Spanish for the Home Games player pages (2026-12-18). The site has no
// locale system, so this is a small dictionary: English is the key and the
// default; Spanish applies when the visitor chose it (?lang=es or the
// language switch, remembered on this device) or the browser prefers Spanish.
// Alert text written by the database stays English until the alerts carry a
// language (database lane). Pinned by __tests__/home-game-spanish.test.mjs.

export const LOCALES = Object.freeze(['en', 'es', 'pt']);
const STORE = 'hg-lang';

export const ES = Object.freeze({
  'Copied. Paste It To Someone You Trust.': 'Copiado. Pégalo En Un Mensaje A Alguien De Confianza.',
  'Sharing Is Not Available On This Device.': 'No Puedes Compartir Desde Este Dispositivo.',
  // Join and the game page
  'Join Group': 'Unirse Al Grupo',
  'Requesting...': 'Enviando Solicitud...',
  'Request Pending': 'Solicitud Pendiente',
  'Member': 'Miembro',
  'Confirm Your Age Before Joining.': 'Confirma Tu Edad Antes De Unirte.',
  // The lineup
  'Who’s Playing': 'Quién Juega',
  'You Are Checked In': 'Ya Registraste Tu Llegada',
  'Check In Opens Two Hours Before The Game.': 'El Registro Abre Dos Horas Antes Del Juego.',
  'Check In Is Closed For This Game. Ask Your Host.': 'El Registro De Este Juego Está Cerrado. Pregunta A Tu Anfitrión.',
  'Checking You In...': 'Registrando Tu Llegada...',
  'I’m Here': 'Ya Llegué',
  'One Tap Tells Your Host You Arrived.': 'Un Toque Le Avisa A Tu Anfitrión Que Llegaste.',
  'You Are Offline. Reconnect And Tap Again.': 'Estás Sin Conexión. Vuelve A Conectarte Y Toca Otra Vez.',
  'Could Not Confirm. Try Again.': 'No Se Pudo Confirmar. Inténtalo Otra Vez.',
  'Reply Coming First, Then Check In.': 'Responde Voy Primero Y Luego Registra Tu Llegada.',
  'Refresh': 'Actualizar',
  'Coming': 'Voy',
  'Maybe': 'Tal Vez',
  'Not Coming': 'No Voy',
  'Waitlisted': 'En Lista De Espera',
  'Request Seat': 'Pedir Asiento',
  'Lock It Up': 'Reservar',
  'RSVPs Closed': 'Respuestas Cerradas',
  'Leave Waiting List': 'Salir De La Lista De Espera',
  'Your Seat Offer Expired.': 'Tu Oferta De Asiento Expiró.',
  'Add To Calendar': 'Agregar Al Calendario',
  'Show Table Map': 'Ver Mapa De Mesas',
  'Compact Seat List': 'Lista Compacta De Asientos',
  'This Game Is No Longer On The Lineup.': 'Este Juego Ya No Está En La Lista.',
  'Live Updates Disconnected. Refresh For Current Seats.': 'Actualizaciones En Vivo Desconectadas. Actualiza Para Ver Los Asientos.',
  'Offline. Reconnect To Verify Your Seat. No Changes Will Be Queued.': 'Sin Conexión. Vuelve A Conectarte Para Verificar Tu Asiento. No Se Guardarán Cambios.',
  // Game-night safety
  'Share With Someone I Trust': 'Compartir Con Alguien De Confianza',
  'Report A Problem': 'Reportar Un Problema',
  'In An Emergency, Call 911 First.': 'En Una Emergencia, Llama Primero Al 911.',
  'What Is Wrong?': '¿Qué Está Pasando?',
  'I Feel Unsafe': 'No Me Siento Seguro',
  'Emergency At The Game': 'Emergencia En El Juego',
  'Something Else Is Wrong': 'Otro Problema',
  'Anything We Should Know': 'Algo Que Debamos Saber',
  Sending: 'Enviando',
  'Send Report': 'Enviar Reporte',
  'Your Report Was Sent To Our Team. If Anyone Is In Danger, Call 911 Now.': 'Tu Reporte Fue Enviado A Nuestro Equipo. Si Alguien Está En Peligro, Llama Al 911 Ahora.',
  // Alerts shown in the page
  'Home Game Cancelled': 'Juego En Casa Cancelado',
  'Seat Confirmed': 'Asiento Confirmado',
  'A Seat Is Held For You': 'Tenemos Un Asiento Para Ti',
  'Game Location Updated': 'Ubicación Del Juego Actualizada',
  'Game Is On': 'El Juego Va',
  'Schedule Changed': 'Cambio De Horario',
  'Español': 'Español',
  'Português': 'Português',
  'English': 'English',
});

export const PT = Object.freeze({
  'Copied. Paste It To Someone You Trust.': 'Copiado. Cole Em Uma Mensagem Para Alguém De Confiança.',
  'Sharing Is Not Available On This Device.': 'Compartilhamento Indisponível Neste Dispositivo.',
  'Join Group': 'Entrar No Grupo',
  'Requesting...': 'Enviando Solicitação...',
  'Request Pending': 'Solicitação Pendente',
  'Member': 'Membro',
  'Confirm Your Age Before Joining.': 'Confirme Sua Idade Antes De Entrar.',
  'Who’s Playing': 'Quem Está Jogando',
  'You Are Checked In': 'Sua Chegada Foi Registrada',
  'Check In Opens Two Hours Before The Game.': 'O Registro Abre Duas Horas Antes Do Jogo.',
  'Check In Is Closed For This Game. Ask Your Host.': 'O Registro Deste Jogo Está Fechado. Pergunte Ao Seu Anfitrião.',
  'Checking You In...': 'Registrando Sua Chegada...',
  'I’m Here': 'Cheguei',
  'One Tap Tells Your Host You Arrived.': 'Um Toque Avisa Ao Seu Anfitrião Que Você Chegou.',
  'You Are Offline. Reconnect And Tap Again.': 'Você Está Sem Conexão. Reconecte E Toque De Novo.',
  'Could Not Confirm. Try Again.': 'Não Foi Possível Confirmar. Tente De Novo.',
  'Reply Coming First, Then Check In.': 'Responda Vou Primeiro E Depois Registre Sua Chegada.',
  'Refresh': 'Atualizar',
  'Coming': 'Vou',
  'Maybe': 'Talvez',
  'Not Coming': 'Não Vou',
  'Waitlisted': 'Na Lista De Espera',
  'Request Seat': 'Pedir Lugar',
  'Lock It Up': 'Reservar Lugar',
  'RSVPs Closed': 'Confirmações Encerradas',
  'Leave Waiting List': 'Sair Da Lista De Espera',
  'Your Seat Offer Expired.': 'Sua Oferta De Lugar Expirou.',
  'Add To Calendar': 'Adicionar Ao Calendário',
  'Show Table Map': 'Ver Mapa Da Mesa',
  'Compact Seat List': 'Lista Compacta De Lugares',
  'This Game Is No Longer On The Lineup.': 'Este Jogo Não Está Mais Na Programação.',
  'Live Updates Disconnected. Refresh For Current Seats.': 'Atualizações Ao Vivo Desconectadas. Atualize Para Ver Lugares Atuais.',
  'Offline. Reconnect To Verify Your Seat. No Changes Will Be Queued.': 'Sem Conexão. Reconecte Para Verificar Seu Lugar. Nenhuma Alteração Será Salva.',
  'Share With Someone I Trust': 'Compartilhar Com Alguém De Confiança',
  'Report A Problem': 'Relatar Um Problema',
  'In An Emergency, Call 911 First.': 'Em Caso De Emergência, Ligue Para O Socorro Primeiro.',
  'What Is Wrong?': 'O Que Está Acontecendo?',
  'I Feel Unsafe': 'Não Me Sinto Seguro',
  'Emergency At The Game': 'Emergência No Jogo',
  'Something Else Is Wrong': 'Outro Problema',
  'Anything We Should Know': 'Algo Que Devemos Saber',
  Sending: 'Enviando',
  'Send Report': 'Enviar Relatório',
  'Your Report Was Sent To Our Team. If Anyone Is In Danger, Call 911 Now.': 'Seu Relatório Foi Enviado Para Nossa Equipe. Se Alguém Estiver Em Perigo, Ligue Para A Emergência Agora.',
  'Home Game Cancelled': 'Jogo Caseiro Cancelado',
  'Seat Confirmed': 'Lugar Confirmado',
  'A Seat Is Held For You': 'Um Lugar Está Reservado Para Você',
  'Game Location Updated': 'Local Do Jogo Atualizado',
  'Game Is On': 'Jogo Confirmado',
  'Schedule Changed': 'Horário Alterado',
  'Español': 'Español',
  'Português': 'Português',
  'English': 'English',
});

export function pickLocale({ query, stored, languages } = {}) {
  const q = String(query || '').toLowerCase();
  if (LOCALES.includes(q)) return q;
  if (LOCALES.includes(stored)) return stored;
  const first = (Array.isArray(languages) ? languages : []).map((l) => String(l).toLowerCase())[0] || '';
  if (first.startsWith('es')) return 'es';
  if (first.startsWith('pt')) return 'pt';
  return 'en';
}

export function currentLocale(win = globalThis.window) {
  if (!win) return 'en';
  let stored = null;
  try { stored = win.localStorage?.getItem(STORE); } catch { stored = null; }
  const query = new URLSearchParams(win.location?.search || '').get('lang');
  return pickLocale({ query, stored, languages: win.navigator?.languages });
}

export function rememberLocale(locale, win = globalThis.window) {
  if (!LOCALES.includes(locale)) return;
  try { win?.localStorage?.setItem(STORE, locale); } catch { /* private mode */ }
  try { win?.dispatchEvent(new Event('hg-lang')); } catch { /* server */ }
}

// English text is the key. An untranslated string falls back to English.
export function t(text, locale = 'en') {
  if (locale === 'es') return Object.prototype.hasOwnProperty.call(ES, text) ? ES[text] : text;
  if (locale === 'pt') return Object.prototype.hasOwnProperty.call(PT, text) ? PT[text] : text;
  return text;
}
