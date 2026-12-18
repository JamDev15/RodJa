// Accounts whose Electric bill page works like Water meters: one card per
// room, with the rate typed on each card, instead of one main bill split by
// every room's reading. Every other account keeps the main-bill sheet.

const PER_ROOM_ELECTRIC_ACCOUNTS = new Set([
  "cmx2ou4i8000008jpwmp4zqim", // RYC DORMITTELLE AND SPACE RENTAL
]);

export const usesPerRoomElectric = (accountId: string) => PER_ROOM_ELECTRIC_ACCOUNTS.has(accountId);
