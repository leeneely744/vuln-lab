# 認可: 権限マトリックス

対象: `src/routes/comments.ts` のコメント機能(一覧・投稿・編集・削除)

## 権限マトリックス(あるべき仕様)

各セルに「許可」または「拒否」を書く。条件があれば括弧で添える。編集機能は未実装だが、仕様として埋める。

| 操作 \ 主体 | 未ログイン(guest) | 本人(owner) | 他のログインユーザー |
|---|---|---|---|
| 一覧（全員のコメントが閲覧できる） | 許可 | 許可 | 許可 |
| 投稿 | 拒否 | 許可 | ログインユーザー：許可, 他人名義での投稿：拒否 |
| 編集 | 拒否 | 許可 | 拒否 |
| 削除 | 拒否 | 許可 | 拒否 |

## 予測(テスト前に書く)

現在のコードで、上のマトリックスに違反しているセルとその理由。

- guest:投稿:投稿できる
- guest:削除:全ユーザーのコメントが削除できる。
- owner:編集:できない（そもそも編集機能がない）
- 他のログインユーザー:一覧:他人のコメントは見れない
- 他のログインユーザー:投稿:Author欄に他人の名前を入れればなり済ませる
- 他のログインユーザー:削除:削除される（悪意有るユーザーがリクエスト内容を改ざんして id を変更すれば可能）

# Policies

- Guest tries to post, edit, or delete: Guest can see comments, but they cannot see others. But if evil users try it, 401 error is returned.
  - Why: Guest is unknows user, so this is authentication problem.
- Logged-in user tries to touch someone else's comment: 403 error is returned.
  - Why: This is the authorization problem, so 403 error is suited.
- Posting under someone else's name: The server find author name by cookie and not use author property. If attackers set invalid author name to requests, the server ignores it. The request will success(302) and the saved author is `Bob` if `author=Alice` is sent.
  - Why: People cannot use others name.

## Expected results (allowed cells)

| Subject × Action | Expected status | Data check afterward |
|---|---|---|
| guest × list | 200 | Can see all comments |
| owner × list | 200 | Can see all comments |
| other logged-in user × list | 200 | Can see all comments |
| logged-in user × post | 302 | A new comment is saved. Author is the session user. |
| owner × edit | 302 | A target comment is updated. |
| owner × delete | 302 | A target comment is deleted. |

Denied cells: Guest get status 401. Other user get 403. Data is not changed.

## Edit endpoint

- Method and path: POST /comments/:id/edit
- Request body fields: CSRF token, body for the comment.
- CSRF token: Required.

## Test results

実行日: 2026-11-11
対象コミット: b91b239

| 削除 | 予測 | 仕様(ステータス / データ) | 実際(ステータス / データ) | 判定 |
|---|---|---|---|---|
| guest | 削除できる | 401/残っている | 302/消えている | 違反 |
| owner | 削除できる | 302/消えている | 302/消えている | 仕様通り |
| 他のログインユーザー(Bob → Alice) | 削除できる | 403/残っている | 302/消えている | 違反 |

| 投稿 | 予測 | 仕様(ステータス / データ) | 実際(ステータス / データ) | 判定 |
|---|---|---|---|---|
| guest | 保存される | 401/保存されない | 302/保存される | 違反 |
| 他のログインユーザー(Bob → Alice) | 他人名義で保存される | 302/セッションユーザーで保存 | 302/他人名義で保存 | 違反 |

実行日: 2026-12-17
対象コミット: f73aa8e

| 閲覧 | 予測 | 仕様(ステータス / データ) | 実際(ステータス / データ) | 判定 |
|---|---|---|---|---|
| 他のログインユーザー(Alice → Bob) | 閲覧できない | 200/見れる | 200/見れない   | 違反 |

わかったこと:　現在のコードには削除するリクエストを飛ばしたユーザーを判定する機能がなく、誰でも任意のコメントを削除できてしまう。 セッションでユーザーを特定する仕組みはあるが、削除の処理では使ってない。
