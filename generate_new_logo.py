import os
from PIL import Image, ImageDraw

def create_sekurex_new_icon(size=512):
    """
    Creates the SekureX green interlocking 'S' logo in a dark rounded squircle
    with extreme fidelity to the official visual identity.
    """
    scale = 4
    canvas_size = size * scale
    img = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 1. Dark Rounded Squircle Background
    corner_r = canvas_size * 0.265
    pad = canvas_size * 0.03
    squircle_bbox = [pad, pad, canvas_size - pad, canvas_size - pad]

    draw.rounded_rectangle(
        squircle_bbox,
        radius=corner_r,
        fill=(10, 11, 14, 255),
        outline=(26, 29, 36, 255),
        width=int(2.5 * scale)
    )

    def p(x, y):
        return (x * (canvas_size / 64), y * (canvas_size / 64))

    p1_pts_64 = [
        (36.65, 7.87),
        (45.77, 12.51),
        (19.31, 27.71),
        (35.04, 37.36),
        (35.58, 40.04),
        (29.85, 43.26),
        (15.37, 35.04),
        (13.94, 32.89),
        (13.94, 21.63),
        (15.37, 19.49)
    ]
    p1_pts = [p(x, y) for x, y in p1_pts_64]
    p2_pts_64 = [(64 - x, 64 - y) for x, y in p1_pts_64]
    p2_pts = [p(x, y) for x, y in p2_pts_64]

    brand_green = (32, 205, 125, 255)
    draw.polygon(p1_pts, fill=brand_green)
    draw.polygon(p2_pts, fill=brand_green)

    return img.resize((size, size), Image.Resampling.LANCZOS)

def create_sekurex_foreground(size=432):
    """
    Creates the transparent adaptive icon foreground for Android.
    The green logo sits centered in the 66% safe zone of the 108dp adaptive canvas.
    """
    scale = 4
    canvas_size = size * scale
    img = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Scale and center within the 108dp canvas:
    # safe zone is 66dp of 108dp (approx 0.61 ratio)
    logo_scale = 0.62
    offset = (1.0 - logo_scale) / 2.0 * canvas_size

    def p(x, y):
        return (offset + x * (canvas_size * logo_scale / 64), offset + y * (canvas_size * logo_scale / 64))

    p1_pts_64 = [
        (36.65, 7.87),
        (45.77, 12.51),
        (19.31, 27.71),
        (35.04, 37.36),
        (35.58, 40.04),
        (29.85, 43.26),
        (15.37, 35.04),
        (13.94, 32.89),
        (13.94, 21.63),
        (15.37, 19.49)
    ]
    p1_pts = [p(x, y) for x, y in p1_pts_64]
    p2_pts_64 = [(64 - x, 64 - y) for x, y in p1_pts_64]
    p2_pts = [p(x, y) for x, y in p2_pts_64]

    brand_green = (32, 205, 125, 255)
    draw.polygon(p1_pts, fill=brand_green)
    draw.polygon(p2_pts, fill=brand_green)

    return img.resize((size, size), Image.Resampling.LANCZOS)

def main():
    os.makedirs("frontend/electron", exist_ok=True)
    os.makedirs("frontend/public", exist_ok=True)

    # 1. High-resolution 512x512
    icon_512 = create_sekurex_new_icon(512)
    icon_512.save("frontend/public/icon-512.png", format="PNG")
    print("Saved frontend/public/icon-512.png")

    # 1b. 192x192
    icon_192 = create_sekurex_new_icon(192)
    icon_192.save("frontend/public/icon-192.png", format="PNG")
    print("Saved frontend/public/icon-192.png")

    # 2. 256x256 for electron
    icon_256 = create_sekurex_new_icon(256)
    icon_256.save("frontend/electron/icon.png", format="PNG")
    print("Saved frontend/electron/icon.png")

    # 3. Multi-resolution Windows ICO
    sizes = [256, 128, 64, 48, 32, 24, 16]
    ico_images = [create_sekurex_new_icon(s) for s in sizes]
    ico_images[0].save(
        "frontend/electron/icon.ico",
        format="ICO",
        sizes=[(s, s) for s in sizes],
        append_images=ico_images[1:]
    )
    ico_images[0].save(
        "frontend/public/favicon.ico",
        format="ICO",
        sizes=[(s, s) for s in sizes],
        append_images=ico_images[1:]
    )
    print("Saved frontend/electron/icon.ico and public/favicon.ico")

    # 4. Android Mipmap launcher icons
    android_res_base = "frontend/android/app/src/main/res"
    if os.path.exists(android_res_base):
        android_specs = {
            "mipmap-mdpi": (48, 108),
            "mipmap-hdpi": (72, 162),
            "mipmap-xhdpi": (96, 216),
            "mipmap-xxhdpi": (144, 324),
            "mipmap-xxxhdpi": (192, 432),
        }
        for folder, (launcher_sz, fg_sz) in android_specs.items():
            folder_path = os.path.join(android_res_base, folder)
            os.makedirs(folder_path, exist_ok=True)

            # ic_launcher.png & ic_launcher_round.png (full icon with dark background)
            l_img = create_sekurex_new_icon(launcher_sz)
            l_img.save(os.path.join(folder_path, "ic_launcher.png"), format="PNG")
            l_img.save(os.path.join(folder_path, "ic_launcher_round.png"), format="PNG")

            # ic_launcher_foreground.png (clean centered green emblem for adaptive icon)
            fg_img = create_sekurex_foreground(fg_sz)
            fg_img.save(os.path.join(folder_path, "ic_launcher_foreground.png"), format="PNG")
            print(f"Updated {folder} launcher icons ({launcher_sz}px launcher, {fg_sz}px foreground)")

    # 5. Also copy to dist if dist exists
    if os.path.exists("frontend/dist"):
        icon_512.save("frontend/dist/icon-512.png", format="PNG")
        icon_192.save("frontend/dist/icon-192.png", format="PNG")
        ico_images[0].save(
            "frontend/dist/favicon.ico",
            format="ICO",
            sizes=[(s, s) for s in sizes],
            append_images=ico_images[1:]
        )
        print("Updated frontend/dist icons")

if __name__ == "__main__":
    main()
