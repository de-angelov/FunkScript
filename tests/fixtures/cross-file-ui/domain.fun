export schema Message =
  | ArticleLoaded(title: String, slug: String)
  | ArticleMissing(slug: String)

export schema ProfilePatch = {
  bio?: JSNullish<String>
}
