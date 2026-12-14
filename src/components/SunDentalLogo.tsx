import { motion } from "framer-motion";

type SunDentalLogoProps = {
  className?: string;
  floatCenter?: boolean;
  markOnly?: boolean;
};

export function SunDentalLogo({
  className = "",
  floatCenter = false,
  markOnly = false,
}: SunDentalLogoProps) {
  return (
    <svg
      aria-label="Sun Dental House"
      className={className}
      fill="none"
      role="img"
      viewBox={markOnly ? "25 20 150 140" : "0 0 200 194"}
      xmlns="http://www.w3.org/2000/svg"
    >
      <motion.path
        animate={{ opacity: 1, y: 0 }}
        d="M37 78C58 72 75 37 100 28C125 37 142 72 163 78"
        initial={{ opacity: 0, y: -15 }}
        stroke="#064E78"
        strokeLinecap="round"
        strokeWidth="12"
        transition={{ duration: 0.8, ease: "easeOut" }}
      />
      <motion.path
        animate={{ opacity: 1, scale: 1 }}
        d="M61 99C55 95 49 97 45 102C38 110 42 122 48 129C53 135 54 143 57 149C60 155 68 154 70 147C72 141 76 141 79 148C83 157 91 153 91 144C91 132 87 126 86 117C85 108 76 101 68 102L61 99Z"
        initial={{ opacity: 0, scale: 0.7 }}
        style={{ transformOrigin: "65px 127px" }}
        fill="#064E78"
        transition={{ delay: 0.3, type: "spring", stiffness: 190, damping: 15 }}
      />
      <motion.path
        animate={{ opacity: 1, scale: 1 }}
        d="M139 99C145 95 151 97 155 102C162 110 158 122 152 129C147 135 146 143 143 149C140 155 132 154 130 147C128 141 124 141 121 148C117 157 109 153 109 144C109 132 113 126 114 117C115 108 124 101 132 102L139 99Z"
        initial={{ opacity: 0, scale: 0.7 }}
        style={{ transformOrigin: "135px 127px" }}
        fill="#064E78"
        transition={{ delay: 0.45, type: "spring", stiffness: 190, damping: 15 }}
      />
      <motion.path
        animate={{ opacity: 1, scale: 1 }}
        d="M100 78C87 68 70 73 67 88C64 102 73 112 77 124C80 134 79 151 90 153C98 155 99 139 104 138C109 139 110 155 118 153C129 151 128 134 131 124C135 112 144 102 141 88C138 73 121 68 108 78C105 80 103 80 100 78Z"
        initial={{ opacity: 0, scale: 0.7 }}
        style={{ transformOrigin: "104px 114px" }}
        fill="#0288D1"
        transition={{ delay: 0.1, type: "spring", stiffness: 180, damping: 13 }}
      >
        {floatCenter && (
          <animateTransform
            attributeName="transform"
            attributeType="XML"
            dur="3.5s"
            repeatCount="indefinite"
            type="translate"
            values="0 -3; 0 3; 0 -3"
          />
        )}
      </motion.path>
      {!markOnly && (
        <text
          fill="#0F172A"
          fontFamily="Manrope, sans-serif"
          fontSize="18"
          fontWeight="800"
          letterSpacing="0.5"
          textAnchor="middle"
          x="100"
          y="184"
        >
          SUN DENTAL HOUSE
        </text>
      )}
    </svg>
  );
}
