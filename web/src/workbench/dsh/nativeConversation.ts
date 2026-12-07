export class NativeConversation {
  open(_sessionId: string): void {}
  close(_sessionId: string): void {}
}

export function useNativeConversation(_conversation: NativeConversation | undefined, _sessionId: string | undefined): { token: symbol } | undefined {
  return undefined
}

export function useNativeConversationAvailable(_conversation: NativeConversation | undefined): boolean {
  return false
}
