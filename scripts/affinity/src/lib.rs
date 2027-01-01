//! Affinity documents to a portable, data-only representation.
//!
//! The single-use WASM module imports nothing. It cannot open files, resolve
//! linked assets, read the clock, access the network, or start a process.
//! The host owns the input/output copies and terminates the worker after a job.

use base64::{Engine as _, engine::general_purpose::STANDARD};
use craft_affinity::{Limits, model as af, paint as style};
use serde_json::{Value as V, json};
use std::cell::RefCell;

const INPUT_LIMIT: usize = 48 << 20;
const OUTPUT_LIMIT: usize = 48 << 20;
const EMBED_LIMIT: usize = 24 << 20;
type Data<T> = Result<T, String>;

fn limits() -> Limits {
    Limits {
        max_entry: 64 << 20,
        max_total: 128 << 20,
        max_pixel_bytes: 80 << 20,
        max_records: 65536,
        max_record_name_bytes: 2 << 20,
        max_objects: 400_000,
        max_values: 2_000_000,
        max_layers: 12_000,
        max_outline_nodes: 180_000,
        max_chars: 500_000,
        max_cells: 8192,
        max_pressure_points: 100_000,
        max_work: 4_000_000,
        max_layer_name_chars: 300_000,
    }
}

fn rect(r: &af::Rect) -> [f64; 4] {
    [r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0]
}

fn path(p: &af::Path) -> Vec<V> {
    p.subpaths
        .iter()
        .map(|sub| {
            let segments: Vec<_> = sub
                .segments
                .iter()
                .map(|[a, b, c]| [a.x, a.y, b.x, b.y, c.x, c.y])
                .collect();
            json!({"start":[sub.start.x,sub.start.y],"closed":sub.closed,"curves":segments})
        })
        .collect()
}

fn color(v: &style::Color) -> V {
    use style::Color::*;
    match v {
        Rgb { r, g, b, a } => json!(["rgb", r, g, b, a]),
        Gray { v, a } => json!(["gray", v, a]),
        Cmyk { c, m, y, k, a } => json!(["cmyk", c, m, y, k, a]),
        Lab { l, a, b, alpha } => json!(["lab", l, a, b, alpha]),
    }
}
fn gradient(g: &style::Gradient) -> V {
    let stops: Vec<V> = g
        .stops
        .iter()
        .map(|v| json!({"at":v.offset,"color":color(&v.color),"mid":v.half_point()}))
        .collect();
    json!({"type":format!("{:?}",g.kind),"matrix":g.transform.0,"stops":stops})
}
fn paint(v: &style::Paint) -> V {
    match v {
        style::Paint::None => V::Null,
        style::Paint::Solid(t) => color(t),
        style::Paint::Gradient(t) => gradient(t),
    }
}
fn stroke(v: &style::Stroke) -> V {
    json!({
        "slot":v.slot,"width":v.width,"paint":paint(&v.paint),"cap":format!("{:?}",v.cap),
        "join":format!("{:?}",v.join),"align":format!("{:?}",v.align),
        "limit":v.miter_limit,"dash":v.dash,"behind":v.behind,"profile":v.profile,
        "profileSmooth":v.profile_smooth
    })
}
fn effects(e: &af::Effect) -> V {
    use af::Effect::*;
    match e {
        DropShadow {
            color: c,
            opacity,
            radius,
            distance,
            angle,
        } => {
            json!({"type":"shadow","color":color(c),"alpha":opacity,"radius":radius,"distance":distance,"angle":angle})
        }
        InnerShadow {
            color: c,
            opacity,
            radius,
            distance,
            angle,
        } => {
            json!({"type":"inner","color":color(c),"alpha":opacity,"radius":radius,"distance":distance,"angle":angle})
        }
        Blur { opacity, radius } => json!({"type":"blur","alpha":opacity,"radius":radius}),
        InnerGlow {
            color: c,
            opacity,
            radius,
        } => json!({"type":"innerGlow","color":color(c),"alpha":opacity,"radius":radius}),
        OuterGlow {
            color: c,
            opacity,
            radius,
        } => json!({"type":"glow","color":color(c),"alpha":opacity,"radius":radius}),
        Outline {
            color: c,
            opacity,
            width,
            align,
        } => json!({"type":"outline","color":color(c),"alpha":opacity,"width":width,"align":align}),
        Bevel {
            size,
            depth,
            angle,
            highlight,
            highlight_opacity,
            shadow,
            shadow_opacity,
            inner,
        } => {
            json!({"type":"bevel","size":size,"depth":depth,"angle":angle,"light":color(highlight),"lightAlpha":highlight_opacity,"shadow":color(shadow),"shadowAlpha":shadow_opacity,"inner":inner})
        }
        ColorOverlay {
            color: c,
            opacity,
            blend,
        } => {
            json!({"type":"overlay","paint":color(c),"alpha":opacity,"blend":format!("{blend:?}")})
        }
        GradientOverlay {
            gradient: g,
            opacity,
            blend,
        } => {
            json!({"type":"overlay","paint":gradient(g),"alpha":opacity,"blend":format!("{blend:?}")})
        }
    }
}
fn runs(items: &[af::TextRun]) -> Vec<V> {
    items.iter().map(|run|{
        let p=&run.paragraph;
        json!({"text":run.text,"font":run.family,"fallback":run.postscript,
            "size":run.size,"weight":run.weight,"italic":run.italic,"caps":run.all_caps,
            "underline":run.underline,"strike":run.strikethrough,"tracking":run.tracking,
            "horizontal":run.h_scale,"leading":run.leading,"features":run.features,
            "fill":paint(&run.fill),"stroke":run.stroke.as_ref().map(stroke),
            "paragraph":{"align":format!("{:?}",p.align),"first":p.first,"left":p.left,"right":p.right,
                "before":p.space_before,"after":p.space_after,"leading":p.leading,"auto":p.auto_leading}})
    }).collect()
}

fn rgba(w: u32, h: u32, raw: &[u8]) -> Data<Vec<u8>> {
    let mut output = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut output, w, h);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_compression(png::Compression::Fast);
        let mut writer = encoder
            .write_header()
            .map_err(|_| "Invalid pixel dimensions.")?;
        writer
            .write_image_data(raw)
            .map_err(|_| "Cannot convert this pixel layer.")?;
        writer
            .finish()
            .map_err(|_| "Cannot finish the pixel layer.")?;
    }
    Ok(output)
}

struct Convert {
    images: usize,
    warnings: Vec<String>,
}

impl Convert {
    fn warn(&mut self, message: &str) {
        if self.warnings.len() < 128 && !self.warnings.iter().any(|t| t == message) {
            self.warnings.push(message.into());
        }
    }

    fn image(&mut self, image: &af::Image) -> V {
        let w = image.width;
        let h = image.height;
        if w == 0 || h == 0 || w > 16384 || h > 16384 || u64::from(w) * u64::from(h) > 16_000_000 {
            self.warn("A pixel layer was too large to place.");
            return V::Null;
        }
        let converted;
        let bytes = match &image.pixels {
            af::Pixels::Encoded(encoded) => encoded,
            other => {
                let sample;
                let data = match other {
                    af::Pixels::Rgba8(buffer) => buffer,
                    af::Pixels::Cmyka8(buffer) => {
                        self.warn("CMYK layers use approximate RGB colors.");
                        sample = af::Pixels::cmyka8_to_rgba8(buffer);
                        &sample
                    }
                    _ => return V::Null,
                };
                match rgba(w, h, data) {
                    Ok(result) => {
                        converted = result;
                        &converted
                    }
                    Err(e) => {
                        self.warn(&e);
                        return V::Null;
                    }
                }
            }
        };
        let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            "image/png"
        } else if bytes.starts_with(&[255, 216, 255]) {
            "image/jpeg"
        } else {
            self.warn("A placed image has an unsupported encoding.");
            return V::Null;
        };
        if bytes.len() > 12 << 20 || self.images + bytes.len() > EMBED_LIMIT {
            self.warn("A pixel layer exceeds the import size limit.");
            return V::Null;
        }
        self.images += bytes.len();
        json!({"width":w,"height":h,"matrix":image.transform.0,"mime":mime,"data":STANDARD.encode(bytes)})
    }

    fn node(&mut self, n: &af::Node, depth: usize) -> Data<V> {
        use af::Kind::*;
        if depth > 40 {
            return Err("Simplify deeply nested layer groups first.".into());
        }
        let mut result = match &n.kind {
            Layer => json!({"kind":"layer"}),
            Group => json!({"kind":"group"}),
            Artboard {
                rect: r,
                path: p,
                even_odd,
                background,
                strokes,
            } => json!({
                "kind":"artboard","box":rect(r),"path":path(p),"evenOdd":even_odd,
                "fills":background.iter().map(paint).collect::<Vec<_>>(),
                "strokes":strokes.iter().map(stroke).collect::<Vec<_>>() }),
            Shape {
                path: p,
                fills,
                strokes,
                even_odd,
            } => json!({
                "kind":"path","path":path(p),"evenOdd":even_odd,
                "fills":fills.iter().map(paint).collect::<Vec<_>>(),
                "strokes":strokes.iter().map(stroke).collect::<Vec<_>>() }),
            Text(t) => json!({"kind":"text","runs":runs(&t.runs),"box":t.frame.as_ref().map(rect),
                "align":format!("{:?}",t.align),"anchor":[t.anchor.x,t.anchor.y],
                "matrix":t.transform.0,"typeMatrix":t.text_transform.0}),
            Table(t) => {
                let cells: Vec<_> = t
                    .cells
                    .iter()
                    .map(|v| {
                        json!({"runs":runs(&v.runs),"padding":v.inset,
                    "valign":format!("{:?}",v.valign),"merged":v.merged_left})
                    })
                    .collect();
                json!({"kind":"table","rows":t.rows,"columns":t.columns,"cells":cells,"matrix":t.transform.0,
                    "typeMatrix":t.text_transform.0,
                    "vertical":t.vertical.iter().map(|v|v.as_ref().map(stroke)).collect::<Vec<_>>(),
                    "horizontal":t.horizontal.iter().map(|v|v.as_ref().map(stroke)).collect::<Vec<_>>()})
            }
            Image(t) => json!({"kind":"image","image":self.image(t)}),
            MasterInstance {
                master,
                page,
                master_page,
                count,
            } => json!({
                "kind":"master","master":master,"page":page,"masterPage":master_page,"count":count}),
            Unsupported => json!({"kind":"unknown"}),
        };
        if let Some((class, bounds, world, params)) = &n.drawing {
            let mut values = serde_json::Map::new();
            for (key, value) in params {
                values.insert(format!("{key:?}"), json!(value));
            }
            result["drawing"] = json!({"type":format!("{class:?}"),"bounds":bounds,"matrix":world.0,"values":values});
        }
        if let Some((filename, dimensions, transform, linked)) = &n.placement {
            if matches!(n.kind, Image(_) | Unsupported) {
                result["assetName"] = json!(filename);
                if *linked {
                    result["assetLinked"] = json!(true);
                }
                if let Some([width, height]) = dimensions {
                    if result["image"].is_null() {
                        result["kind"] = json!("image");
                        result["slot"] = json!({"width":width,"height":height,"matrix":transform.0});
                    }
                }
            }
        }
        if n.columns > 1 {
            result["columns"] = json!(n.columns);
            result["gutter"] = json!(n.gutter);
        }
        if let Some((p, start, end, reverse)) = &n.first_path {
            result["baseline"] = json!({"path":path(p),"start":start,"end":end,"reverse":reverse});
        }
        for (i, img, m, extend) in &n.pattern_fills {
            if result["fills"].get(*i).is_some() {
                let image = self.image(img);
                if !image.is_null() {
                    result["fills"][*i] =
                        json!({"type":"Bitmap","image":image,"matrix":m.0,"extend":extend});
                }
            }
        }
        if let Some(i) = n.current_fill {
            result["currentFill"] = json!(i);
        }
        if let Some(i) = n.current_stroke {
            result["currentStroke"] = json!(i);
        }
        if !n.paint_order.is_empty() {
            result["paintOrder"] = json!(n.paint_order);
        }
        if n.fill_opacity < 1.0 {
            result["fillOpacity"] = json!(n.fill_opacity);
        }
        if let Some(t) = &n.transparency {
            result["transparency"] = paint(t);
        }
        result["tag"] = json!(format!("{:?}", n.class));
        result["name"] = json!(n.name);
        result["visible"] = json!(n.visible);
        result["locked"] = json!(n.locked);
        result["opacity"] = json!(n.opacity);
        result["blend"] = json!(format!("{:?}", n.blend));
        if let Some(p) = &n.mask {
            result["mask"] = V::Array(path(p));
        }
        if let Some(p) = &n.pixel_mask {
            result["pixelMask"] = self.image(p);
        }
        if !n.adjustments.is_empty() {
            let mut entries = Vec::new();
            for a in &n.adjustments {
                let mut values = serde_json::Map::new();
                for (tag, series) in &a.fields {
                    values.insert(format!("{tag:?}"), json!(series));
                }
                entries.push(json!({"tag":format!("{:?}", a.tag), "name":a.name, "visible":a.visible,
                    "opacity":a.opacity, "masked":a.masked, "blend":a.blend, "values":values}));
            }
            if matches!(n.kind, Unsupported) && n.adjustments[0].tag == n.class {
                result["kind"] = json!("adjustment");
            }
            result["adjustments"] = V::Array(entries);
        }
        if !n.effects.is_empty() {
            result["effects"] = V::Array(n.effects.iter().map(effects).collect());
        }
        if !n.children.is_empty() {
            result["children"] = V::Array(
                n.children
                    .iter()
                    .map(|c| self.node(c, depth + 1))
                    .collect::<Data<_>>()?,
            );
        }
        Ok(result)
    }
    fn spread(&mut self, s: &af::Spread) -> Data<V> {
        let mut result = json!({"bounds":rect(&s.bounds),"pages":s.pages.iter().map(rect).collect::<Vec<_>>(),"transparent":s.transparent});
        if !s.name.is_empty() {
            result["name"] = json!(s.name);
        }
        result["nodes"] = V::Array(
            s.nodes
                .iter()
                .map(|n| self.node(n, 0))
                .collect::<Data<_>>()?,
        );
        Ok(result)
    }
}

fn import(data: &[u8], preview_only: bool) -> Data<V> {
    let header = craft_affinity::container::header(data).map_err(|e| e.to_string())?;
    let mut result = json!({"version":header.version,"spreads":[],"masters":[],"warnings":[]});
    if let Ok(p) = craft_affinity::preview(data) {
        if p.png.len() <= 2 << 20 && p.width <= 2048 && p.height <= 2048 {
            result["preview"] = json!({"width":p.width,"height":p.height,"mime":"image/png","data":STANDARD.encode(p.png)});
        }
    }
    if preview_only {
        if result["preview"].is_null() {
            return Err("No embedded preview is available.".into());
        }
        return Ok(result);
    }
    let doc = match craft_affinity::read(data, limits()) {
        Ok(d) => d,
        Err(e) if !result["preview"].is_null() => {
            result["warnings"] = json!([format!("Only the embedded preview is available: {e}.")]);
            return Ok(result);
        }
        Err(e) => return Err(e.to_string()),
    };
    if doc.spreads.len() + doc.masters.len() > 512 {
        return Err("This document has too many pages.".into());
    }
    let mut convert = Convert {
        images: 0,
        warnings: doc.warnings.into_iter().take(100).collect(),
    };
    if doc.cmyk_profile.is_some() {
        convert.warn("The embedded CMYK profile is not applied.");
    }
    result["dpi"] = json!(doc.dpi);
    result["savedBy"] = json!(doc.saved_by);
    if let Some(text) = doc.cellfolio_credits {
        result["artworkCredits"] = json!(text);
    }
    result["spreads"] = V::Array(
        doc.spreads
            .iter()
            .map(|s| convert.spread(s))
            .collect::<Data<_>>()?,
    );
    result["masters"] = V::Array(
        doc.masters
            .iter()
            .map(|s| convert.spread(s))
            .collect::<Data<_>>()?,
    );
    result["warnings"] = json!(convert.warnings);
    Ok(result)
}

thread_local! {
    static DATA:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
}

#[unsafe(no_mangle)]
pub extern "C" fn reserve(size: usize) -> *mut u8 {
    if size == 0 || size > INPUT_LIMIT {
        return std::ptr::null_mut();
    }
    DATA.with_borrow_mut(|v| {
        v.resize(size, 0);
        v.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn decode(preview_only: u32) -> usize {
    DATA.with_borrow_mut(|data| {
        let result = import(data, preview_only != 0).unwrap_or_else(|e| json!({"error":e}));
        data.clear();
        if serde_json::to_writer(&mut *data, &result).is_err() || data.len() > OUTPUT_LIMIT {
            *data =
                br#"{"error":"This document has too many layers or embedded pixels to import."}"#
                    .to_vec();
        }
        data.len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn output() -> *const u8 {
    DATA.with_borrow(|v| v.as_ptr())
}
