import React, { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { VideoTemplate, VideoExportSettings } from "@/types/video-template";
import { Download, Video } from "lucide-react";
import { toast } from "sonner";

interface VideoExporterProps {
  template: VideoTemplate;
}

export const VideoExporter: React.FC<VideoExporterProps> = ({ template }) => {
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [mediaUrl, setMediaUrl] = useState("");
  const imageRef = useRef<HTMLImageElement | null>(null);
  const isVideo = template.backgroundMedia?.file?.type?.startsWith("video");
  const isImage = template.backgroundMedia?.file?.type?.startsWith("image");

  useEffect(() => {
    if (template.backgroundMedia?.file) {
      const url = URL.createObjectURL(template.backgroundMedia.file);
      setMediaUrl(url);

      // Preload image
      if (isImage) {
        const img = new Image();
        img.src = url;
        img.onload = () => (imageRef.current = img);
      }

      return () => URL.revokeObjectURL(url);
    }
  }, [template.backgroundMedia?.file]);

  const exportSettings: VideoExportSettings = {
    format: "mp4",
    quality: "high",
    fps: template.settings.fps,
  };
  const exportVideo = async () => {
    if (!canvasRef.current) {
      toast.error("Canvas not ready");
      return;
    }

    setIsExporting(true);
    setExportProgress(0);
    chunksRef.current = [];

    try {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Cannot get canvas context");

      canvas.width = template.settings.width;
      canvas.height = template.settings.height;

      const fps = template.settings.fps;
      const duration = template.duration;
      const totalFrames = duration * fps;

      // Draw audio + canvas stream into one MediaStream
      const canvasStream = canvas.captureStream(fps);
      const finalStream = new MediaStream();

      // Add canvas video track
      canvasStream
        .getVideoTracks()
        .forEach((track) => finalStream.addTrack(track));

      // Add audio if exists
      if (template.audioTrack?.file) {
        const audio = new Audio();
        audio.src = URL.createObjectURL(template.audioTrack.file);
        audio.volume = template.audioTrack.volume || 0.7;
        audioRef.current = audio;

        const audioContext = new AudioContext();
        const source = audioContext.createMediaElementSource(audio);
        const dest = audioContext.createMediaStreamDestination();
        source.connect(dest);
        source.connect(audioContext.destination);

        dest.stream
          .getAudioTracks()
          .forEach((track) => finalStream.addTrack(track));

        await audio.play();
      }

      if (isVideo && videoRef.current) {
        await videoRef.current.play();
      }

      const mediaRecorder = new MediaRecorder(finalStream, {
        mimeType: "video/webm;codecs=vp9",
        videoBitsPerSecond: 5_000_000,
      });

      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "video/webm" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${template.name.replace(/\s+/g, "_")}_${Date.now()}.webm`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast.success("Video exported successfully!");
        setIsExporting(false);
        setExportProgress(0);
      };

      mediaRecorder.start();

      // Animation loop
      let frame = 0;

      const drawTextElements = (
        ctx: CanvasRenderingContext2D,
        time: number
      ) => {
        template.textElements.forEach((element) => {
          if (
            time >= element.timing.startTime &&
            time <= element.timing.endTime
          ) {
            const animProgress = Math.min(
              (time - element.timing.startTime) /
                (element.animation?.duration || 1),
              1
            );

            let opacity = 1;
            let scale = 1;
            let translateY = 0;

            switch (element.animation?.type) {
              case "fade-in":
                opacity = animProgress;
                break;
              case "scale-in":
                scale = 0.5 + animProgress * 0.5;
                opacity = animProgress;
                break;
              case "slide-in":
                translateY = (1 - animProgress) * 50;
                opacity = animProgress;
                break;
            }

            ctx.save();
            ctx.globalAlpha = opacity;
            const x = (element.position.x / 100) * canvas.width;
            const y = (element.position.y / 100) * canvas.height + translateY;
            ctx.font = `${element.style.fontWeight} ${
              element.style.fontSize * scale
            }px ${element.style.fontFamily}`;
            ctx.fillStyle = element.style.color;
            ctx.textAlign = element.style.textAlign as CanvasTextAlign;
            ctx.textBaseline = "middle";

            if (element.style.textShadow) {
              ctx.shadowColor = "rgba(0,0,0,0.8)";
              ctx.shadowBlur = 4;
              ctx.shadowOffsetX = 2;
              ctx.shadowOffsetY = 2;
            }

            const lines = element.text.split("\n");
            const lineHeight = element.style.fontSize * scale * 1.2;
            lines.forEach((line, i) => {
              ctx.fillText(
                line,
                x,
                y + (i - (lines.length - 1) / 2) * lineHeight
              );
            });

            ctx.restore();
          }
        });
      };

      const renderFrame = () => {
        const time = frame / fps;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (isVideo && videoRef.current) {
          ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        } else if (isImage && imageRef.current) {
          ctx.drawImage(imageRef.current, 0, 0, canvas.width, canvas.height);
        } else {
          const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
          gradient.addColorStop(0, "#667eea");
          gradient.addColorStop(1, "#764ba2");
          ctx.fillStyle = gradient;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        drawTextElements(ctx, time);
        setExportProgress((frame / totalFrames) * 100);
        frame++;

        if (frame <= totalFrames) {
          setTimeout(renderFrame, 1000 / fps);
        } else {
          mediaRecorder.stop();
        }
      };

      renderFrame();
    } catch (err) {
      console.error("Export error:", err);
      toast.error("Failed to export video");
      setIsExporting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Video className="h-5 w-5" />
          Export Video
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="text-sm text-muted-foreground">
          Export your video template as a downloadable file.
        </div>

        {isExporting && (
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Exporting...</span>
              <span>{Math.round(exportProgress)}%</span>
            </div>
            <Progress value={exportProgress} className="w-full" />
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
          <div>Format: WebM</div>
          <div>Quality: high</div>
          <div>Duration: {template.duration}s</div>
        </div>

        <Button onClick={exportVideo} disabled={isExporting} className="w-full">
          <Download className="h-4 w-4 mr-2" />
          {isExporting ? "Exporting..." : "Export Video"}
        </Button>

        <canvas
          ref={canvasRef}
          style={{ display: "none" }}
          width={template.settings.width}
          height={template.settings.height}
        />

        {isVideo && mediaUrl && (
          <video
            ref={videoRef}
            src={mediaUrl}
            muted
            playsInline
            preload="auto"
            style={{ display: "none" }}
          />
        )}
      </CardContent>
    </Card>
  );
};
