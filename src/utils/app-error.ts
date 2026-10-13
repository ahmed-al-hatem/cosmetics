/**
 * أساس أخطاء الأعمال المعروفة (OrderError، TransitionError، ReceiptError...).
 * `code` بيوصل للواجهة كما هو وبيترجم من `errors.<CODE>` بـ messages/ar.json،
 * و `details` بيوصل كمان، فممنوع يكون فيه شي سري. أي خطأ تاني بيصير UNKNOWN.
 */
export class AppError<C extends string = string> extends Error {
  constructor(
    public readonly code: C,
    public readonly details?: unknown,
  ) {
    super(code);
    this.name = new.target.name;
  }
}
