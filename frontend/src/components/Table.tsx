import React from 'react';

export const Table: React.FC<{
  headers: string[];
  children: React.ReactNode;
  stackOnMobile?: boolean;
}> = ({ headers, children, stackOnMobile = true }) => (
  <div className="br-table-wrap">
    <table className={`br-table ${stackOnMobile ? 'br-table-stack' : ''}`}>
      <thead>
        <tr>
          {headers.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
