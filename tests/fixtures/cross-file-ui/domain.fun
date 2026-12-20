export schema Message =
  | ArticleLoaded(title: String, slug: String)
  | ArticleMissing(slug: String)
