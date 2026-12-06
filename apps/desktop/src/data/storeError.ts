/** A change the store couldn't make, such as a record that's gone. The message is safe to show. */
export class StoreError extends Error {
  override name = "StoreError";
}
