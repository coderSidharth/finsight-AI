from PIL import Image, ImageDraw, ImageFont
import os

def create_receipt(filename, vendor, amount, date):
    # Create white image
    img = Image.new('RGB', (600, 400), color = (255, 255, 255))
    d = ImageDraw.Draw(img)
    
    # Try to load a default font
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 36)
        title_font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 48)
    except:
        font = ImageFont.load_default()
        title_font = font

    # Draw text
    d.text((150, 50), "RENT RECEIPT", fill=(0,0,0), font=title_font)
    d.text((50, 150), f"Vendor: {vendor}", fill=(0,0,0), font=font)
    d.text((50, 220), f"Amount: {amount} INR", fill=(0,0,0), font=font)
    d.text((50, 290), f"Date: {date}", fill=(0,0,0), font=font)
    
    path = os.path.expanduser(f"~/Downloads/{filename}")
    img.save(path)
    print(f"Created {path}")

create_receipt("test_normal_2.png", "Green Estates Ltd", "25000", "2026-08-01")
create_receipt("test_normal_3.png", "Green Estates Ltd", "25000", "2026-09-01")
create_receipt("test_amount_spike.png", "Green Estates Ltd", "150000", "2026-10-08")
create_receipt("test_duplicate.png", "Green Estates Ltd", "25000", "2026-08-01")
create_receipt("test_old_date.png", "Green Estates Ltd", "25000", "2018-05-15")
create_receipt("test_suspicious_vendor.png", "V3ndor999", "25000", "2026-10-08")