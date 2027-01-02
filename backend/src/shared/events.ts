// â”€â”€â”€ Lobby Events â”€â”€â”€
export const LOBBY_EVENTS = {
  CREATE: 'lobby:create',
  JOIN: 'lobby:join',
  LEAVE: 'lobby:leave',
  LEFT: 'lobby:left',
  PLAYER_READY: 'lobby:player_ready',
  TEAM_SELECT: 'lobby:team_select',
  ADD_BOT: 'lobby:add_bot',
  REMOVE_PLAYER: 'lobby:remove_player',
  REMOVED: 'lobby:removed',
  STATE: 'lobby:state',
  ERROR: 'lobby:error',
  PLAYER_JOINED: 'lobby:player_joined',
  PLAYER_LEFT: 'lobby:player_left',
  HOST_CHANGED: 'lobby:host_changed',
  START_GAME: 'lobby:start_game',
  GAME_STARTING: 'lobby:game_starting',
  BACK_TO_LOBBY: 'lobby:back_to_lobby',
  REMATCH_REQUEST: 'lobby:rematch_request',
  REMATCH_STATE: 'lobby:rematch_state',
  CHAT_MESSAGE: 'lobby:chat_message',
  CHAT_REPORT: 'lobby:chat_report',
  CHAT_REPORT_RESULT: 'lobby:chat_report_result',
} as const;

// â”€â”€â”€ Game Events â”€â”€â”€
export const GAME_EVENTS = {
  STATE: 'game:state',
  MOVE: 'game:move',
  RESULT: 'game:result',
  ERROR: 'game:error',
  REQUEST_STATE: 'game:request_state',
  SURRENDER: 'game:surrender',
} as const;

// â”€â”€â”€ Bingo-Specific Events â”€â”€â”€
export const BINGO_EVENTS = {
  PLACE_NUMBER: 'bingo:place_number',
  CHOOSE_NUMBER: 'bingo:choose_number',
  RANDOMIZE_BOARD: 'bingo:randomize_board',
} as const;

// â”€â”€â”€ Ludo-Specific Events â”€â”€â”€
export const LUDO_EVENTS = {
  ROLL_DICE: 'ludo:roll_dice',
  DICE_ROLLED: 'ludo:dice_rolled',
  MOVE_TOKEN: 'ludo:move_token',
  ADD_BOT: 'ludo:add_bot',
  REMOVE_BOT: 'ludo:remove_bot',
} as const;

// â”€â”€â”€ Chess-Specific Events â”€â”€â”€
// Client â†’ Server: move, resign, draw_offer, draw_response, rejoin, spectate.
// Server â†’ Room / Sender: state, move_applied, move_rejected, clock_tick,
//   draw_offer (broadcast), draw_declined, game_over.
export const CHESS_EVENTS = {
  // client â†’ server
  MOVE: 'chess:move',
  RESIGN: 'chess:resign',
  DRAW_OFFER: 'chess:draw_offer',
  DRAW_RESPONSE: 'chess:draw_response',
  REJOIN: 'chess:rejoin',
  SPECTATE: 'chess:spectate',
  // server â†’ client/room
  STATE: 'chess:state',
  MOVE_APPLIED: 'chess:move_applied',
  MOVE_REJECTED: 'chess:move_rejected',
  CLOCK_TICK: 'chess:clock_tick',
  DRAW_DECLINED: 'chess:draw_declined',
  GAME_OVER: 'chess:game_over',
} as const;

// â”€â”€â”€ UNO-Specific Events â”€â”€â”€
// Client â†’ Server: play (card, chosen colour), draw, pass, take (accept pending
//   draw), challenge (a Wild Draw Four), call_uno, catch (an opponent), rejoin,
//   spectate.
// Server â†’ Room: state (per-player redacted view), event (transient cues),
//   round_over, game_over.
export const UNO_EVENTS = {
  // client â†’ server
  PLAY: 'uno:play',
  DRAW: 'uno:draw',
  PASS: 'uno:pass',
  TAKE: 'uno:take',
  CHALLENGE: 'uno:challenge',
  CALL_UNO: 'uno:call_uno',
  CATCH: 'uno:catch',
  SURRENDER: 'uno:surrender',
  CHOOSE_SEVEN: 'uno:choose_seven',
  CHOOSE_OPENING_COLOR: 'uno:choose_opening_color',
  CHOOSE_ROULETTE_COLOR: 'uno:choose_roulette_color',
  JUMP_IN: 'uno:jump_in',
  REJOIN: 'uno:rejoin',
  SPECTATE: 'uno:spectate',
  // server â†’ client/room
  STATE: 'uno:state',
  EVENT: 'uno:event',
  ROUND_OVER: 'uno:round_over',
  GAME_OVER: 'uno:game_over',
  ERROR: 'uno:error',
} as const;

// â”€â”€â”€ Photobooth-Specific Events â”€â”€â”€
// Client â†’ Server: configure (host picks layout+theme), start_capture (host),
//   capture (send a half-photo), confirm ("continue"), retake, set_filter.
// Server â†’ Room: state (per-player view), complete (strip finished â†’ reveal).
export const PHOTOBOOTH_EVENTS = {
  // client â†’ server
  CONFIGURE: 'photobooth:configure',
  START_CAPTURE: 'photobooth:start_capture',
  CAPTURE: 'photobooth:capture',
  CONFIRM: 'photobooth:confirm',
  RETAKE: 'photobooth:retake',
  SET_FILTER: 'photobooth:set_filter',
  // server â†’ client/room
  STATE: 'photobooth:state',
  COMPLETE: 'photobooth:complete',
} as const;

export const TICTACTOE_EVENTS = {
  MOVE: 'tictactoe:move',
  STATE: 'tictactoe:state',
  RESULT: 'tictactoe:result',
  ERROR: 'tictactoe:error',
} as const;

export const CONNECTFOUR_EVENTS = {
  DROP: 'connectfour:drop',
  STATE: 'connectfour:state',
  RESULT: 'connectfour:result',
  ERROR: 'connectfour:error',
} as const;

export const DISTINCT_GAME_EVENTS = {
  ACTION: 'distinct:action',
  STATE: 'distinct:state',
  RESULT: 'distinct:result',
  ERROR: 'distinct:error',
} as const;

// â”€â”€â”€ Voice Chat Events (WebRTC Signaling) â”€â”€â”€
export const VOICE_EVENTS = {
  JOIN: 'voice:join',
  LEAVE: 'voice:leave',
  OFFER: 'voice:offer',
  ANSWER: 'voice:answer',
  ICE_CANDIDATE: 'voice:ice_candidate',
  PEER_JOINED: 'voice:peer_joined',
  PEER_LEFT: 'voice:peer_left',
  TOGGLE_MUTE: 'voice:toggle_mute',
  MUTE_STATUS: 'voice:mute_status',
} as const;

// â”€â”€â”€ Auth Events â”€â”€â”€
export const AUTH_EVENTS = {
  AUTHENTICATE: 'auth:authenticate',
  AUTHENTICATED: 'auth:authenticated',
  SESSION_INVALID: 'auth:session_invalid',
  ERROR: 'auth:error',
} as const;
