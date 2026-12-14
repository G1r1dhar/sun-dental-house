import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, CalendarDays, Newspaper, Play, X } from "lucide-react";
import type { BlogPost } from "../data/cms";
import { Reveal } from "./Reveal";

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function NewsBlogs() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [selectedPost, setSelectedPost] = useState<BlogPost | null>(null);
  const [playingVideoIds, setPlayingVideoIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const loadPosts = async () => {
      try {
        const response = await fetch("/api/blogs", { signal: controller.signal });
        const result: { posts?: BlogPost[]; message?: string } = await response.json();
        if (!response.ok) throw new Error(result.message || "Clinic news is unavailable.");
        setPosts(result.posts ?? []);
        setError("");
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === "AbortError") return;
        setError(requestError instanceof Error ? requestError.message : "Clinic news is unavailable.");
      } finally {
        setLoading(false);
      }
    };
    void loadPosts();
    const refresh = window.setInterval(loadPosts, 30_000);
    return () => {
      window.clearInterval(refresh);
      controller.abort();
    };
  }, []);

  return (
    <>
      <section className="news-section section-pad" id="news-blogs">
        <div className="container">
          <Reveal className="section-heading">
            <div>
              <h2>News &amp; dental health blogs</h2>
              <p>Updates and practical oral-health guidance from Dr. Diwakar and the Sun Dental House team.</p>
            </div>
          </Reveal>

          {loading ? (
            <div className="cms-public-state"><span className="small-loader" /> Loading clinic news…</div>
          ) : error ? (
            <div className="cms-public-state" role="status">{error}</div>
          ) : posts.length ? (
            <div className="news-grid">
              {posts.map((post, index) => {
                const contentType = post.contentType ?? "Article / Clinic Update";
                const isYouTube = contentType === "YouTube Video / Educational Reel";
                const isUploadedVideo = contentType === "Uploaded Video";
                const isVideoPlaying = playingVideoIds.includes(post._id);
                return (
                  <Reveal delay={index * 0.06} key={post._id}>
                  <article className="news-card">
                    <div className={`news-card-cover ${isVideoPlaying ? "news-video-playing" : ""}`}>
                      {isYouTube && isVideoPlaying ? (
                        <iframe
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                          loading="lazy"
                          src={`https://www.youtube-nocookie.com/embed/${post.youtubeVideoId}?autoplay=1`}
                          title={post.title}
                        />
                      ) : isUploadedVideo ? (
                        <video controls playsInline poster={post.coverImageUrl || undefined} preload="metadata" src={post.videoUrl} />
                      ) : post.coverImageUrl ? (
                        <img alt="" loading="lazy" src={post.coverImageUrl} />
                      ) : (
                        <div className="news-cover-placeholder"><Newspaper size={30} /></div>
                      )}
                      {isYouTube && !isVideoPlaying && (
                        <button
                          aria-label={`Play ${post.title}`}
                          className="news-video-play"
                          onClick={() => setPlayingVideoIds((current) => [...current, post._id])}
                          type="button"
                        ><Play fill="currentColor" size={23} /></button>
                      )}
                      <span className="cms-category-pill">{post.category}</span>
                    </div>
                    <div className="news-card-content">
                      <span className="news-date"><CalendarDays size={14} /> {formatDate(post.publishedAt)}</span>
                      <h3>{post.title}</h3>
                      <p>{post.summary || post.description}</p>
                      {!isYouTube && !isUploadedVideo && <button className="text-button" onClick={() => setSelectedPost(post)} type="button">
                        Read Full Article <ArrowUpRight size={16} />
                      </button>}
                    </div>
                  </article>
                  </Reveal>
                );
              })}
            </div>
          ) : (
            <div className="cms-public-state case-empty">
              <Newspaper size={24} />
              <strong>No news or videos published yet</strong>
              <span>Clinic updates, articles, and dental-care videos will appear here.</span>
            </div>
          )}
        </div>
      </section>

      <AnimatePresence>
        {selectedPost && (
          <motion.div
            animate={{ opacity: 1 }}
            className="cms-modal-backdrop"
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSelectedPost(null);
            }}
          >
            <motion.article
              aria-labelledby="blog-reader-title"
              aria-modal="true"
              className="cms-reader-modal blog-reader"
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              role="dialog"
              transition={{ duration: 0.2 }}
            >
              <button aria-label="Close article" className="cms-modal-close" onClick={() => setSelectedPost(null)} type="button"><X size={19} /></button>
              {selectedPost.coverImageUrl && <img alt="" className="cms-reader-cover" loading="lazy" src={selectedPost.coverImageUrl} />}
              <span className="cms-category-pill">{selectedPost.category}</span>
              <h2 id="blog-reader-title">{selectedPost.title}</h2>
              <p className="cms-reader-meta"><CalendarDays size={14} /> {formatDate(selectedPost.publishedAt)} · By {selectedPost.author}</p>
              {selectedPost.summary && <p className="blog-reader-summary">{selectedPost.summary}</p>}
              <div className="blog-reader-body">{selectedPost.description}</div>
              <p className="cms-clinical-note">This article is for general information and is not a substitute for a dental examination or personalized advice.</p>
            </motion.article>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
